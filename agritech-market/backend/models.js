const mongoose = require("mongoose");

const { Schema } = mongoose;
const objectId = Schema.Types.ObjectId;

const userSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
  password: { type: String, required: true, select: false },
  role: {
    type: String,
    required: true,
    enum: ["farmer", "customer", "business", "landowner", "admin"]
  },
  location: { type: String, trim: true, default: "", maxlength: 200 },
  phone: { type: String, trim: true, default: "", maxlength: 40 },
  approved: { type: Boolean, default: false },
  active: { type: Boolean, default: true }
}, { timestamps: true });

const productSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, trim: true, default: "", maxlength: 2000 },
  category: { type: String, trim: true, default: "Other", maxlength: 80 },
  unit: { type: String, trim: true, default: "kg", maxlength: 40 },
  price: { type: Number, required: true, min: 0.01 },
  quantity: { type: Number, required: true, min: 0, validate: Number.isInteger },
  imageUrls: { type: [{ type: String, trim: true }], default: [], validate: urls => urls.length <= 5 },
  deal: { type: String, trim: true, default: "", maxlength: 120 },
  dealPrice: { type: Number, default: null, min: 0.01 },
  dealPeriod: { type: String, enum: ["none", "daily", "weekly"], default: "none" },
  dealExpiresAt: { type: Date, default: null },
  farmer: { type: objectId, ref: "User", required: true }
}, { timestamps: true });
productSchema.index({ createdAt: -1 });
productSchema.index({ farmer: 1, createdAt: -1 });

const orderSchema = new Schema({
  buyer: { type: objectId, ref: "User", required: true },
  farmer: { type: objectId, ref: "User", required: true },
  product: { type: objectId, ref: "Product", required: true },
  productName: { type: String, required: true, trim: true },
  quantity: { type: Number, required: true, min: 1, validate: Number.isInteger },
  unitPrice: { type: Number, required: true, min: 0.01 },
  total: { type: Number, required: true, min: 0.01 },
  deliveryAddress: { type: String, trim: true, required: true, maxlength: 500 },
  status: {
    type: String,
    enum: ["Pending", "Accepted", "Rejected", "Dispatched", "Shipped", "Delivered", "Cancelled"],
    default: "Pending"
  }
}, { timestamps: true });
orderSchema.index({ buyer: 1, createdAt: -1 });
orderSchema.index({ farmer: 1, createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 });

const landSchema = new Schema({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  location: { type: String, required: true, trim: true, maxlength: 200 },
  description: { type: String, trim: true, default: "", maxlength: 2000 },
  area: { type: Number, required: true, min: 0.01 },
  areaUnit: { type: String, trim: true, default: "acres", maxlength: 40 },
  rent: { type: Number, required: true, min: 0.01 },
  imageUrls: { type: [{ type: String, trim: true }], default: [], validate: urls => urls.length <= 5 },
  owner: { type: objectId, ref: "User", required: true }
}, { timestamps: true });
landSchema.index({ createdAt: -1 });

const leaseSchema = new Schema({
  land: { type: objectId, ref: "Land", required: true },
  farmer: { type: objectId, ref: "User", required: true },
  status: { type: String, enum: ["Pending", "Accepted", "Rejected"], default: "Pending" }
}, { timestamps: true });
leaseSchema.index({ land: 1, farmer: 1 }, { unique: true });

const complaintSchema = new Schema({
  user: { type: objectId, ref: "User", required: true },
  message: { type: String, required: true, trim: true, maxlength: 3000 },
  status: { type: String, enum: ["Open", "Resolved"], default: "Open" }
}, { timestamps: true });
complaintSchema.index({ createdAt: -1 });

module.exports = {
  User: mongoose.models.User || mongoose.model("User", userSchema),
  Product: mongoose.models.Product || mongoose.model("Product", productSchema),
  Order: mongoose.models.Order || mongoose.model("Order", orderSchema),
  Land: mongoose.models.Land || mongoose.model("Land", landSchema),
  Lease: mongoose.models.Lease || mongoose.model("Lease", leaseSchema),
  Complaint: mongoose.models.Complaint || mongoose.model("Complaint", complaintSchema)
};
