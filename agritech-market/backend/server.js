require("dotenv").config();

const bcrypt = require("bcryptjs");
const cors = require("cors");
const express = require("express");
const helmet = require("helmet");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { Complaint, Land, Lease, Order, Product, User } = require("./models");

const app = express();
const orderStatuses = ["Pending", "Accepted", "Rejected", "Dispatched", "Shipped", "Delivered", "Cancelled"];
const orderStages = {
  all: null,
  received: ["Pending", "Accepted"],
  dispatched: ["Dispatched", "Shipped", "Delivered"],
  shipped: ["Shipped"],
  delivered: ["Delivered"],
  history: ["Delivered", "Rejected", "Cancelled"]
};
const roles = ["farmer", "customer", "business", "landowner"];
const asyncRoute = handler => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

app.disable("x-powered-by");
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    const allowed = (process.env.FRONTEND_URL || "http://localhost:5173")
      .split(",")
      .map(value => value.trim());
    if (!origin || allowed.includes(origin)) return callback(null, true);
    return callback(new Error("This website origin is not allowed by the API."));
  }
}));
app.use(express.json({ limit: "1mb" }));

function validId(id) {
  return mongoose.isValidObjectId(id);
}

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: "You do not have permission to perform this action." });
    }
    return next();
  };
}

async function authenticate(req, res, next) {
  const token = req.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ message: "Sign in to continue." });
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(payload.sub).select("-password");
    if (!user || !user.active) return res.status(401).json({ message: "This account is unavailable." });
    req.user = user;
    return next();
  } catch (error) {
    if (error.name === "JsonWebTokenError" || error.name === "TokenExpiredError")
      return res.status(401).json({ message: "Your session has expired. Please sign in again." });
    return next(error);
  }
}

function imageUrls(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 5) fail(400, "Provide no more than five image URLs.");
  return value.map(value => {
    if (typeof value !== "string") fail(400, "Image URLs must be valid HTTP or HTTPS links.");
    let url;
    try {
      url = new URL(value.trim());
    } catch {
      fail(400, "Image URLs must be valid HTTP or HTTPS links.");
    }
    if (!["http:", "https:"].includes(url.protocol)) fail(400, "Image URLs must use HTTP or HTTPS.");
    return url.toString();
  });
}

function productFields(body) {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const price = Number(body.price);
  const quantity = Number(body.quantity);
  const dealPrice = body.dealPrice === "" || body.dealPrice == null ? null : Number(body.dealPrice);
  const deal = typeof body.deal === "string" ? body.deal.trim() : "";
  const dealPeriod = deal ? body.dealPeriod : "none";
  if (!name || name.length > 120 || !Number.isFinite(price) || price <= 0 ||
      !Number.isInteger(quantity) || quantity < 0)
    fail(400, "Enter a product name, positive price, and whole-number stock quantity.");
  if (deal) {
    if (!["daily", "weekly"].includes(dealPeriod) || !Number.isFinite(dealPrice) ||
        dealPrice <= 0 || dealPrice >= price)
      fail(400, "A deal needs a lower deal price and a daily or weekly duration.");
  } else if (dealPrice !== null) {
    fail(400, "Add a deal title and duration for the deal price.");
  }
  const dealExpiresAt = deal
    ? new Date(Date.now() + (dealPeriod === "daily" ? 24 : 168) * 60 * 60 * 1000)
    : null;
  return {
    name,
    description: typeof body.description === "string" ? body.description.trim() : "",
    category: typeof body.category === "string" ? body.category.trim() : "Other",
    unit: typeof body.unit === "string" ? body.unit.trim() : "kg",
    price,
    quantity,
    imageUrls: imageUrls(body.imageUrls),
    deal,
    dealPrice,
    dealPeriod,
    dealExpiresAt
  };
}

function landFields(body) {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const location = typeof body.location === "string" ? body.location.trim() : "";
  const area = Number(body.area);
  const rent = Number(body.rent);
  if (!title || !location || !Number.isFinite(area) || area <= 0 ||
      !Number.isFinite(rent) || rent <= 0)
    fail(400, "Enter a land title, location, positive area, and positive monthly rent.");
  return {
    title,
    location,
    area,
    rent,
    areaUnit: typeof body.areaUnit === "string" ? body.areaUnit.trim() : "acres",
    description: typeof body.description === "string" ? body.description.trim() : "",
    imageUrls: imageUrls(body.imageUrls)
  };
}

function populatedOrder(query, admin = false) {
  return query
    .populate("buyer", admin ? "name -_id" : "name email")
    .populate("farmer", "name location")
    .populate("product", "name");
}

app.get("/health", (req, res) => res.json({ status: "ok" }));

app.post("/auth/register", asyncRoute(async (req, res) => {
  const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
  const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = req.body.password;
  const role = req.body.role;
  if (!name || name.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof password !== "string" || password.length < 8 || password.length > 128 ||
      !roles.includes(role))
    fail(400, "Enter your name, a valid email, a password of at least eight characters, and an eligible role.");
  const existing = await User.exists({ email });
  if (existing) fail(409, "An account with that email already exists.");
  const user = await User.create({
    name,
    email,
    password: await bcrypt.hash(password, 12),
    role,
    location: typeof req.body.location === "string" ? req.body.location.trim() : "",
    approved: false
  });
  res.status(201).json({ message: "Account created. Sign in to continue.", id: user.id });
}));

app.post("/auth/login", asyncRoute(async (req, res) => {
  const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body.password === "string" ? req.body.password : "";
  const user = await User.findOne({ email }).select("+password");
  if (!user || !user.active || !(await bcrypt.compare(password, user.password)))
    fail(401, "Email or password is incorrect.");
  const token = jwt.sign({ sub: user.id }, process.env.JWT_SECRET, { expiresIn: "12h" });
  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      location: user.location,
      phone: user.phone,
      approved: user.approved
    }
  });
}));

app.get("/auth/me", authenticate, (req, res) => res.json(req.user));

app.patch("/auth/profile", authenticate, asyncRoute(async (req, res) => {
  const updates = {};
  for (const field of ["name", "location", "phone"]) {
    if (typeof req.body[field] === "string") updates[field] = req.body[field].trim();
  }
  if (updates.name !== undefined && (!updates.name || updates.name.length > 100))
    fail(400, "Name must be between 1 and 100 characters.");
  const user = await User.findByIdAndUpdate(req.user.id, updates, {
    new: true, runValidators: true
  }).select("-password");
  res.json(user);
}));

app.get("/products", asyncRoute(async (req, res) => {
  const filter = {};
  if (req.query.search) {
    const search = String(req.query.search).trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { name: { $regex: search, $options: "i" } },
      { category: { $regex: search, $options: "i" } },
      { description: { $regex: search, $options: "i" } }
    ];
  }
  const products = await Product.find(filter).sort({ createdAt: -1 })
    .populate("farmer", "name location").lean();
  res.json(products);
}));

app.post("/products", authenticate, requireRole("farmer"), asyncRoute(async (req, res) => {
  res.status(201).json(await Product.create({ ...productFields(req.body), farmer: req.user.id }));
}));

app.patch("/products/:id", authenticate, requireRole("farmer", "admin"), asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) fail(400, "Invalid product ID.");
  const filter = { _id: req.params.id };
  if (req.user.role === "farmer") filter.farmer = req.user.id;
  const product = await Product.findOneAndUpdate(filter, productFields(req.body), {
    new: true, runValidators: true
  }).populate("farmer", "name location");
  if (!product) fail(404, "Product not found.");
  res.json(product);
}));

app.delete("/products/:id", authenticate, requireRole("farmer", "admin"), asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) fail(400, "Invalid product ID.");
  const filter = { _id: req.params.id };
  if (req.user.role === "farmer") filter.farmer = req.user.id;
  const product = await Product.findOneAndDelete(filter);
  if (!product) fail(404, "Product not found.");
  res.json({ message: "Product removed." });
}));

app.post("/orders", authenticate, requireRole("customer", "business"), asyncRoute(async (req, res) => {
  if (!validId(req.body.productId)) fail(400, "Choose a valid product.");
  const quantity = Number(req.body.quantity);
  const deliveryAddress = typeof req.body.deliveryAddress === "string" ? req.body.deliveryAddress.trim() : "";
  if (!Number.isInteger(quantity) || quantity < 1) fail(400, "Enter a whole-number quantity greater than zero.");
  if (deliveryAddress.length < 5 || deliveryAddress.length > 500)
    fail(400, "Enter a delivery address between 5 and 500 characters.");
  if (req.user.role === "business" && !req.user.approved)
    fail(403, "Your business account must be approved before ordering.");

  const product = await Product.findOneAndUpdate(
    { _id: req.body.productId, quantity: { $gte: quantity } },
    { $inc: { quantity: -quantity } },
    { new: true }
  );
  if (!product) fail(400, "Product unavailable or stock is insufficient.");
  const dealActive = product.deal && product.dealExpiresAt > new Date();
  const unitPrice = dealActive ? product.dealPrice : product.price;
  try {
    const order = await Order.create({
      buyer: req.user.id,
      farmer: product.farmer,
      product: product._id,
      productName: product.name,
      quantity,
      unitPrice,
      total: Number((unitPrice * quantity).toFixed(2)),
      deliveryAddress
    });
    res.status(201).json(await populatedOrder(Order.findById(order.id), false).lean());
  } catch (error) {
    await Product.updateOne({ _id: product.id }, { $inc: { quantity } });
    throw error;
  }
}));

app.get("/orders", authenticate, asyncRoute(async (req, res) => {
  const stage = req.query.stage;
  if (stage !== undefined && !Object.hasOwn(orderStages, stage))
    fail(400, "Choose all, received, dispatched, shipped, delivered, or history as the order stage.");
  const filter = {};
  if (req.user.role === "farmer") filter.farmer = req.user.id;
  else if (req.user.role !== "admin") filter.buyer = req.user.id;
  if (stage && stage !== "all") filter.status = { $in: orderStages[stage] };
  const orders = await populatedOrder(Order.find(filter).sort({ createdAt: -1 }), req.user.role === "admin").lean();
  res.json(orders);
}));

app.patch("/orders/:id", authenticate, requireRole("farmer", "admin"), asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) fail(400, "Invalid order ID.");
  if (!orderStatuses.includes(req.body.status)) fail(400, "Choose a valid order status.");
  const filter = { _id: req.params.id };
  if (req.user.role === "farmer") filter.farmer = req.user.id;
  const order = await Order.findOne(filter);
  if (!order) fail(404, "Order not found.");
  if (req.user.role === "farmer") {
    const transitions = {
      Pending: ["Accepted", "Rejected"],
      Accepted: ["Dispatched", "Shipped"],
      Dispatched: ["Delivered"],
      Shipped: ["Delivered"]
    };
    if (!transitions[order.status]?.includes(req.body.status))
      fail(400, `Cannot change an order from ${order.status} to ${req.body.status}.`);
  }
  order.status = req.body.status;
  await order.save();
  res.json(order);
}));

app.get("/lands", asyncRoute(async (req, res) => {
  res.json(await Land.find().sort({ createdAt: -1 }).populate("owner", "name location").lean());
}));

app.post("/lands", authenticate, requireRole("landowner"), asyncRoute(async (req, res) => {
  res.status(201).json(await Land.create({ ...landFields(req.body), owner: req.user.id }));
}));

app.patch("/lands/:id", authenticate, requireRole("landowner", "admin"), asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) fail(400, "Invalid land listing ID.");
  const filter = { _id: req.params.id };
  if (req.user.role === "landowner") filter.owner = req.user.id;
  const land = await Land.findOneAndUpdate(filter, landFields(req.body), {
    new: true, runValidators: true
  }).populate("owner", "name location");
  if (!land) fail(404, "Land listing not found.");
  res.json(land);
}));

app.delete("/lands/:id", authenticate, requireRole("landowner", "admin"), asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) fail(400, "Invalid land listing ID.");
  const filter = { _id: req.params.id };
  if (req.user.role === "landowner") filter.owner = req.user.id;
  const land = await Land.findOneAndDelete(filter);
  if (!land) fail(404, "Land listing not found.");
  await Lease.deleteMany({ land: land._id });
  res.json({ message: "Land listing and its lease requests were removed." });
}));

app.post("/leases", authenticate, requireRole("farmer", "business"), asyncRoute(async (req, res) => {
  if (req.user.role === "business" && !req.user.approved)
    fail(403, "Your business account must be approved before requesting a lease.");
  if (!validId(req.body.landId)) fail(400, "Choose a valid land listing.");
  const land = await Land.findById(req.body.landId);
  if (!land) fail(404, "Land listing not found.");
  if (land.owner.equals(req.user.id)) fail(400, "You cannot request to lease your own land.");
  const lease = await Lease.create({ land: land._id, farmer: req.user.id });
  res.status(201).json(lease);
}));

app.get("/leases", authenticate, asyncRoute(async (req, res) => {
  let filter = {};
  if (["farmer", "business"].includes(req.user.role)) filter.farmer = req.user.id;
  else if (req.user.role === "landowner") {
    const lands = await Land.find({ owner: req.user.id }).select("_id").lean();
    filter.land = { $in: lands.map(land => land._id) };
  } else if (req.user.role !== "admin") fail(403, "You do not have permission to view lease requests.");
  const leases = await Lease.find(filter).sort({ createdAt: -1 })
    .populate({ path: "land", select: "title location rent owner", populate: { path: "owner", select: "name" } })
    .populate("farmer", "name email role")
    .lean();
  res.json(leases);
}));

app.patch("/leases/:id", authenticate, requireRole("landowner", "admin"), asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) fail(400, "Invalid lease request ID.");
  if (!["Accepted", "Rejected"].includes(req.body.status)) fail(400, "Choose Accepted or Rejected.");
  const lease = await Lease.findById(req.params.id).populate("land", "owner");
  if (!lease) fail(404, "Lease request not found.");
  if (req.user.role === "landowner" && !lease.land.owner.equals(req.user.id))
    fail(403, "You can only manage requests for your own land.");
  lease.status = req.body.status;
  await lease.save();
  res.json(lease);
}));

app.post("/complaints", authenticate, asyncRoute(async (req, res) => {
  const message = typeof req.body.message === "string" ? req.body.message.trim() : "";
  if (!message || message.length > 3000) fail(400, "Enter a message between 1 and 3000 characters.");
  res.status(201).json(await Complaint.create({ user: req.user.id, message }));
}));

app.get("/admin/stats", authenticate, requireRole("admin"), asyncRoute(async (req, res) => {
  const [users, farmers, products, orders, lands, openComplaints, pendingBusinesses] = await Promise.all([
    User.countDocuments(),
    User.countDocuments({ role: "farmer", active: true }),
    Product.countDocuments(),
    Order.countDocuments(),
    Land.countDocuments(),
    Complaint.countDocuments({ status: "Open" }),
    User.countDocuments({ role: "business", approved: false, active: true })
  ]);
  res.json({ users, farmers, products, orders, lands, openComplaints, pendingBusinesses });
}));

app.get("/admin/users", authenticate, requireRole("admin"), asyncRoute(async (req, res) => {
  res.json(await User.find().select("-password").sort({ createdAt: -1 }).lean());
}));

app.patch("/admin/users/:id", authenticate, requireRole("admin"), asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) fail(400, "Invalid user ID.");
  const updates = {};
  if (typeof req.body.active === "boolean") updates.active = req.body.active;
  if (typeof req.body.approved === "boolean") updates.approved = req.body.approved;
  if (!Object.keys(updates).length) fail(400, "Provide a valid active or approved setting.");
  if (req.params.id === req.user.id && updates.active === false)
    fail(400, "You cannot deactivate your own administrator account.");
  const user = await User.findByIdAndUpdate(req.params.id, updates, {
    new: true, runValidators: true
  }).select("-password");
  if (!user) fail(404, "User not found.");
  res.json(user);
}));

app.get("/admin/complaints", authenticate, requireRole("admin"), asyncRoute(async (req, res) => {
  res.json(await Complaint.find().sort({ createdAt: -1 }).populate("user", "name email").lean());
}));

app.patch("/admin/complaints/:id", authenticate, requireRole("admin"), asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) fail(400, "Invalid complaint ID.");
  const complaint = await Complaint.findByIdAndUpdate(
    req.params.id, { status: "Resolved" }, { new: true, runValidators: true }
  );
  if (!complaint) fail(404, "Complaint not found.");
  res.json(complaint);
}));

app.use((req, res) => res.status(404).json({ message: "API endpoint not found." }));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.code === 11000) return res.status(409).json({ message: "That record already exists." });
  if (error.name === "ValidationError" || error.name === "CastError")
    return res.status(400).json({ message: error.message });
  if (error.status) return res.status(error.status).json({ message: error.message });
  console.error(`API error on ${req.method} ${req.originalUrl}:`, error);
  return res.status(500).json({ message: "The server could not complete the request." });
});

async function start() {
  const { MONGO_URI, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!MONGO_URI) throw new Error("Set MONGO_URI in backend/.env.");
  if (!JWT_SECRET || JWT_SECRET.length < 32)
    throw new Error("Set JWT_SECRET to a unique value of at least 32 characters.");
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12)
    throw new Error("Set ADMIN_EMAIL and an ADMIN_PASSWORD of at least 12 characters.");

  await mongoose.connect(MONGO_URI);
  const email = ADMIN_EMAIL.trim().toLowerCase();
  const existingAdmin = await User.findOne({ email });
  if (!existingAdmin) {
    await User.create({
      name: "Platform Administrator",
      email,
      password: await bcrypt.hash(ADMIN_PASSWORD, 12),
      role: "admin",
      approved: true
    });
    console.log("Bootstrap administrator created.");
  } else if (existingAdmin.role !== "admin") {
    throw new Error("ADMIN_EMAIL is already registered to a non-administrator account.");
  }

  const port = Number(process.env.PORT) || 5000;
  app.listen(port, () => console.log(`AgriTech API listening on port ${port}.`));
}

if (require.main === module) {
  start().catch(error => {
    console.error("Could not start AgriTech API:", error.message);
    process.exitCode = 1;
  });
}

module.exports = app;
