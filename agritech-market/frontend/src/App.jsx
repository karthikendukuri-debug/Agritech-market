import { useEffect, useMemo, useState } from "react";
import api, { errorMessage } from "./api.js";

const blankProduct = {
  name: "",
  category: "",
  description: "",
  price: "",
  quantity: "",
  unit: "kg",
  imageText: "",
  deal: "",
  dealPrice: "",
  dealPeriod: "none",
};
const blankLand = {
  title: "",
  location: "",
  area: "",
  areaUnit: "acres",
  rent: "",
  description: "",
  imageText: "",
};
const orderFilters = [
  ["all", "All orders"],
  ["received", "Received"],
  ["dispatched", "Dispatched"],
  ["shipped", "Shipped"],
  ["delivered", "Delivered"],
  ["history", "Order history"],
];

function savedUser() {
  try {
    return JSON.parse(window.localStorage.getItem("agritech-user") || "null");
  } catch {
    return null;
  }
}

function money(value) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);
}

function dateLabel(value) {
  return value
    ? new Date(value).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "—";
}

function getImages(text) {
  return text
    .split(/[\n,]+/)
    .map((value) => value.trim())
    .filter(Boolean);
}

export default function App() {
  const [user, setUser] = useState(savedUser);
  const [tab, setTab] = useState("market");
  const [notice, setNotice] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [products, setProducts] = useState([]);
  const [lands, setLands] = useState([]);
  const [orders, setOrders] = useState([]);
  const [leases, setLeases] = useState([]);
  const [users, setUsers] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [stats, setStats] = useState({});
  const [search, setSearch] = useState("");
  const [stage, setStage] = useState("all");
  const [authMode, setAuthMode] = useState("login");
  const [authForm, setAuthForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "customer",
  });
  const [productForm, setProductForm] = useState(blankProduct);
  const [editingProductId, setEditingProductId] = useState("");
  const [landForm, setLandForm] = useState(blankLand);
  const [editingLandId, setEditingLandId] = useState("");
  const [profileForm, setProfileForm] = useState({
    name: "",
    location: "",
    phone: "",
  });
  const [complaint, setComplaint] = useState("");
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [busy, setBusy] = useState(false);

  function notify(message) {
    setNotice(message);
    window.setTimeout(
      () => setNotice((current) => (current === message ? "" : current)),
      4500,
    );
  }

  function signOut() {
    window.localStorage.removeItem("agritech-token");
    window.localStorage.removeItem("agritech-user");
    setUser(null);
    setOrders([]);
    setLeases([]);
    setTab("market");
    notify("You have signed out.");
  }

  useEffect(() => {
    let active = true;
    api
      .get("/products")
      .then(({ data }) => active && setProducts(data))
      .catch(
        (error) =>
          active && notify(`Could not load products: ${errorMessage(error)}`),
      );
    api
      .get("/lands")
      .then(({ data }) => active && setLands(data))
      .catch(
        (error) =>
          active &&
          notify(`Could not load land listings: ${errorMessage(error)}`),
      );
    return () => {
      active = false;
    };
  }, [refresh]);

  useEffect(() => {
    if (!user) return undefined;
    let active = true;
    const requests = [];
    if (["farmer", "customer", "business", "admin"].includes(user.role)) {
      const suffix =
        ["received", "dispatched", "shipped", "delivered", "history"].includes(
          stage,
        )
          ? `?stage=${stage}`
          : "";
      requests.push(
        api
          .get(`/orders${suffix}`)
          .then(({ data }) => active && setOrders(data)),
      );
    }
    if (["farmer", "business", "landowner", "admin"].includes(user.role))
      requests.push(
        api.get("/leases").then(({ data }) => active && setLeases(data)),
      );
    if (user.role === "admin") {
      requests.push(
        api.get("/admin/stats").then(({ data }) => active && setStats(data)),
        api.get("/admin/users").then(({ data }) => active && setUsers(data)),
        api
          .get("/admin/complaints")
          .then(({ data }) => active && setComplaints(data)),
      );
    }
    Promise.all(requests).catch((error) => {
      if (!active) return;
      if (error.response?.status === 401) signOut();
      else notify(`Could not load your dashboard: ${errorMessage(error)}`);
    });
    return () => {
      active = false;
    };
  }, [user?.id, user?.role, stage, refresh]);

  useEffect(() => {
    if (!user) return undefined;
    setProfileForm({
      name: user.name || "",
      location: user.location || "",
      phone: user.phone || "",
    });
    return undefined;
  }, [user?.id]);

  const visibleProducts = useMemo(() => {
    const value = search.trim().toLowerCase();
    if (!value) return products;
    return products.filter((product) =>
      [
        product.name,
        product.category,
        product.description,
        product.farmer?.name,
      ].some((field) =>
        String(field || "")
          .toLowerCase()
          .includes(value),
      ),
    );
  }, [products, search]);

  async function submitAuth(event) {
    event.preventDefault();
    setBusy(true);
    try {
      if (authMode === "register") {
        await api.post("/auth/register", authForm);
        setAuthMode("login");
        notify("Account created. Sign in to continue.");
      } else {
        const { data } = await api.post("/auth/login", {
          email: authForm.email,
          password: authForm.password,
        });
        window.localStorage.setItem("agritech-token", data.token);
        window.localStorage.setItem("agritech-user", JSON.stringify(data.user));
        setUser(data.user);
        setTab(data.user.role === "admin" ? "admin" : "market");
        notify(`Welcome, ${data.user.name}.`);
        setRefresh((value) => value + 1);
      }
    } catch (error) {
      notify(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function editProduct(product) {
    const { _id, imageUrls = [], ...values } = product;
    setEditingProductId(_id);
    setProductForm({
      ...blankProduct,
      ...values,
      imageText: imageUrls.join("\n"),
      price: String(values.price),
      quantity: String(values.quantity),
      dealPrice: values.dealPrice == null ? "" : String(values.dealPrice),
    });
    setTab("market");
    window.setTimeout(
      () =>
        document
          .getElementById("market-listings")
          ?.scrollIntoView({ behavior: "smooth" }),
      0,
    );
  }

  function editLand(land) {
    const { _id, imageUrls = [], ...values } = land;
    setEditingLandId(_id);
    setLandForm({
      ...blankLand,
      ...values,
      imageText: imageUrls.join("\n"),
      area: String(values.area),
      rent: String(values.rent),
    });
    setTab("land");
    window.setTimeout(
      () =>
        document
          .querySelector(".page-content")
          ?.scrollIntoView({ behavior: "smooth" }),
      0,
    );
  }

  async function submitProduct(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const { imageText, ...values } = productForm;
      const payload = {
        ...values,
        price: Number(values.price),
        quantity: Number(values.quantity),
        dealPrice: values.dealPrice === "" ? null : Number(values.dealPrice),
        imageUrls: getImages(imageText),
      };
      if (editingProductId)
        await api.patch(`/products/${editingProductId}`, payload);
      else await api.post("/products", payload);
      setProductForm(blankProduct);
      setEditingProductId("");
      setRefresh((value) => value + 1);
      notify(
        editingProductId
          ? "Product listing updated."
          : "Your product listing is live.",
      );
    } catch (error) {
      notify(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function submitLand(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const { imageText, ...values } = landForm;
      const payload = {
        ...values,
        area: Number(values.area),
        rent: Number(values.rent),
        imageUrls: getImages(imageText),
      };
      if (editingLandId) await api.patch(`/lands/${editingLandId}`, payload);
      else await api.post("/lands", payload);
      setLandForm(blankLand);
      setEditingLandId("");
      setRefresh((value) => value + 1);
      notify(
        editingLandId
          ? "Land listing updated."
          : "Your land listing is published.",
      );
    } catch (error) {
      notify(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function placeOrder(event) {
    event.preventDefault();
    if (!selectedProduct) return;
    setBusy(true);
    try {
      await api.post("/orders", {
        productId: selectedProduct._id,
        quantity: Number(quantity),
        deliveryAddress,
      });
      setSelectedProduct(null);
      setDeliveryAddress("");
      setRefresh((value) => value + 1);
      notify("Order placed. Track it in your Orders.");
    } catch (error) {
      notify(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function runAction(action, successMessage, refreshData = true) {
    try {
      await action();
      if (refreshData) setRefresh((value) => value + 1);
      notify(successMessage);
    } catch (error) {
      notify(errorMessage(error));
    }
  }

  async function updateOrder(id, status) {
    await runAction(
      () => api.patch(`/orders/${id}`, { status }),
      "Order status updated.",
    );
  }

  async function saveProfile(event) {
    event.preventDefault();
    await runAction(
      async () => {
        const { data } = await api.patch("/auth/profile", profileForm);
        const updated = { ...user, ...data };
        setUser(updated);
        window.localStorage.setItem("agritech-user", JSON.stringify(updated));
      },
      "Profile saved.",
      false,
    );
  }

  async function sendComplaint(event) {
    event.preventDefault();
    await runAction(
      () =>
        api
          .post("/complaints", { message: complaint })
          .then(() => setComplaint("")),
      "Message sent to the team.",
      user?.role === "admin",
    );
  }

  const navItems = [
    ["market", "Marketplace"],
    ["land", "Land leasing"],
    ...(user && ["farmer", "customer", "business", "admin"].includes(user.role)
      ? [["orders", "Orders"]]
      : []),
    ...(user?.role === "admin" ? [["admin", "Admin"]] : []),
    ...(user ? [["account", "My account"]] : []),
  ];

  return (
    <div className="app-shell">
      <header className="topbar">
        <a
          className="brand"
          href="#"
          onClick={(event) => {
            event.preventDefault();
            setTab("market");
          }}
        >
          <span className="brand-mark">f</span>
          <span>
            field<span className="brand-and">&</span>fork
            <small>AGRI MARKET</small>
          </span>
        </a>
        <nav aria-label="Main navigation">
          {navItems.map(([id, label]) => (
            <button
              key={id}
              className={tab === id ? "nav-link selected" : "nav-link"}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="top-actions">
          {user ? (
            <>
              <span className="user-tag">
                {user.name} <i>{user.role}</i>
              </span>
              <button
                className="button button-outline small-button"
                onClick={signOut}
              >
                Sign out
              </button>
            </>
          ) : (
            <>
              <button
                className="button button-outline small-button"
                onClick={() => {
                  setTab("market");
                  setAuthMode("register");
                  window.setTimeout(() => {
                    document.getElementById("account")?.scrollIntoView({ behavior: "smooth" });
                  }, 0);
                }}
              >
                Create account
              </button>
              <button
                className="button button-green small-button"
                onClick={() => {
                  setTab("market");
                  setAuthMode("login");
                  window.setTimeout(() => {
                    document.getElementById("account")?.scrollIntoView({ behavior: "smooth" });
                  }, 0);
                }}
              >
                Sign in
              </button>
            </>
          )}
        </div>
      </header>

      {notice && (
        <div className="toast" role="status">
          <span>{notice}</span>
          <button aria-label="Dismiss" onClick={() => setNotice("")}>
            ×
          </button>
        </div>
      )}

      <main>
        {tab === "market" && (
          <>
            <section className="hero">
              <div className="hero-text">
                <span className="eyebrow">
                  <span className="dot" /> GROWN CLOSE. SHARED DIRECT.
                </span>
                <h1>
                  Good food starts
                  <br />
                  with <em>good people.</em>
                </h1>
                <p>
                  A simpler path from the field to your table. Meet local
                  growers, find fresh produce, and build better connections.
                </p>
                <button
                  className="button button-cream"
                  onClick={() =>
                    document
                      .getElementById("market-listings")
                      ?.scrollIntoView({ behavior: "smooth" })
                  }
                >
                  Explore the market <span>↗</span>
                </button>
                <div className="hero-note">
                  <span>✳</span> A fairer marketplace for every grower
                </div>
              </div>
              <div
                className="hero-art"
                aria-label="Illustration of a farm and growing crops"
              >
                <div className="sun" />
                <div className="hill hill-back" />
                <div className="hill hill-front" />
                <div className="crop-row crop-one">♧ ♧ ♧ ♧ ♧</div>
                <div className="crop-row crop-two">♧ ♧ ♧ ♧</div>
                <div className="hero-sticker">
                  FRESH
                  <br />
                  <b>FROM THE FIELD</b>
                </div>
              </div>
              <div className="hero-count">
                01 <span /> 03
              </div>
            </section>

            <section className="promise-row">
              <div>
                <b>✳</b>
                <span>
                  <strong>Closer to the source</strong>
                  <small>Buy directly from local growers</small>
                </span>
              </div>
              <div>
                <b>⌂</b>
                <span>
                  <strong>Tools for every grower</strong>
                  <small>Manage listings and fulfil orders</small>
                </span>
              </div>
              <div>
                <b>↗</b>
                <span>
                  <strong>Room to grow</strong>
                  <small>Discover land and new opportunities</small>
                </span>
              </div>
            </section>

            <section className="content-section" id="market-listings">
              <div className="section-head">
                <div>
                  <span className="eyebrow">THE GOOD STUFF</span>
                  <h2>
                    Fresh from the market<span className="green-dot">.</span>
                  </h2>
                  <p>
                    Picked with care and shared straight from the people who
                    grow it.
                  </p>
                </div>
                <label className="search-control">
                  <span>⌕</span>
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search products"
                    aria-label="Search products"
                  />
                </label>
              </div>

              {["farmer", "admin"].includes(user?.role) && (
                <form className="panel" onSubmit={submitProduct}>
                  <div className="panel-heading">
                    <div>
                      <span className="eyebrow">YOUR FARM, YOUR LISTING</span>
                      <h3>
                        {editingProductId ? "Edit product" : "List a product"}
                      </h3>
                    </div>
                    {editingProductId && (
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => {
                          setEditingProductId("");
                          setProductForm(blankProduct);
                        }}
                      >
                        Cancel edit
                      </button>
                    )}
                    <span className="panel-symbol">＋</span>
                  </div>
                  <div className="form-grid">
                    <label>
                      Product name
                      <input
                        required
                        maxLength="120"
                        value={productForm.name}
                        onChange={(event) =>
                          setProductForm({
                            ...productForm,
                            name: event.target.value,
                          })
                        }
                        placeholder="Heirloom tomatoes"
                      />
                    </label>
                    <label>
                      Category
                      <input
                        value={productForm.category}
                        onChange={(event) =>
                          setProductForm({
                            ...productForm,
                            category: event.target.value,
                          })
                        }
                        placeholder="Vegetables"
                      />
                    </label>
                    <label>
                      Price (₹)
                      <input
                        required
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={productForm.price}
                        onChange={(event) =>
                          setProductForm({
                            ...productForm,
                            price: event.target.value,
                          })
                        }
                      />
                    </label>
                    <label>
                      Available quantity
                      <input
                        required
                        type="number"
                        min="0"
                        step="1"
                        value={productForm.quantity}
                        onChange={(event) =>
                          setProductForm({
                            ...productForm,
                            quantity: event.target.value,
                          })
                        }
                      />
                    </label>
                    <label>
                      Unit
                      <input
                        value={productForm.unit}
                        onChange={(event) =>
                          setProductForm({
                            ...productForm,
                            unit: event.target.value,
                          })
                        }
                        placeholder="kg, bunch, crate"
                      />
                    </label>
                    <label>
                      Deal name
                      <input
                        value={productForm.deal}
                        onChange={(event) =>
                          setProductForm({
                            ...productForm,
                            deal: event.target.value,
                          })
                        }
                        placeholder="Optional special offer"
                      />
                    </label>
                    <label>
                      Deal price (₹)
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={productForm.dealPrice}
                        onChange={(event) =>
                          setProductForm({
                            ...productForm,
                            dealPrice: event.target.value,
                          })
                        }
                        placeholder="Below regular price"
                      />
                    </label>
                    <label>
                      Deal duration
                      <select
                        value={productForm.dealPeriod}
                        onChange={(event) =>
                          setProductForm({
                            ...productForm,
                            dealPeriod: event.target.value,
                          })
                        }
                      >
                        <option value="none">No deal</option>
                        <option value="daily">Daily · 24 hours</option>
                        <option value="weekly">Weekly · 7 days</option>
                      </select>
                    </label>
                    <label className="full-width">
                      Image URLs
                      <textarea
                        rows="2"
                        value={productForm.imageText}
                        onChange={(event) =>
                          setProductForm({
                            ...productForm,
                            imageText: event.target.value,
                          })
                        }
                        placeholder="Paste up to five image links, separated by commas"
                      />
                    </label>
                    <label className="full-width">
                      Description
                      <textarea
                        rows="2"
                        maxLength="2000"
                        value={productForm.description}
                        onChange={(event) =>
                          setProductForm({
                            ...productForm,
                            description: event.target.value,
                          })
                        }
                        placeholder="Tell buyers about your harvest"
                      />
                    </label>
                  </div>
                  <button className="button button-green" disabled={busy}>
                    {busy
                      ? "Saving…"
                      : editingProductId
                        ? "Save changes"
                        : "Publish listing"}{" "}
                    <span>↗</span>
                  </button>
                </form>
              )}

              {visibleProducts.length ? (
                <div className="product-grid">
                  {visibleProducts.map((product) => (
                    <ProductCard
                      key={product._id}
                      product={product}
                      user={user}
                      onOrder={() => {
                        setSelectedProduct(product);
                        setQuantity(1);
                      }}
                      onEdit={() => editProduct(product)}
                      onDelete={() =>
                        runAction(
                          () => api.delete(`/products/${product._id}`),
                          "Product removed.",
                        )
                      }
                    />
                  ))}
                </div>
              ) : (
                <EmptyState
                  title={
                    search
                      ? "No matching products"
                      : "The market is getting ready"
                  }
                  text={
                    search
                      ? "Try a different search."
                      : "Farmer listings will show up here."
                  }
                />
              )}
              {!user && (
                <AuthPanel
                  mode={authMode}
                  setMode={setAuthMode}
                  form={authForm}
                  setForm={setAuthForm}
                  onSubmit={submitAuth}
                  busy={busy}
                />
              )}
            </section>
          </>
        )}

        {tab === "land" && (
          <section className="content-section page-content">
            <PageHeading
              eyebrow="GROWING TOGETHER"
              title="Find room to grow"
              text="Discover farmland for lease, or connect your land with a grower."
            />
            {(user?.role === "landowner" ||
              (user?.role === "admin" && editingLandId)) && (
              <form className="panel" onSubmit={submitLand}>
                <div className="panel-heading">
                  <div>
                    <span className="eyebrow">
                      OPEN YOUR LAND TO NEW POSSIBILITIES
                    </span>
                    <h3>
                      {editingLandId
                        ? "Edit land listing"
                        : "List land for lease"}
                    </h3>
                  </div>
                  {editingLandId && (
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => {
                        setEditingLandId("");
                        setLandForm(blankLand);
                      }}
                    >
                      Cancel edit
                    </button>
                  )}
                  <span className="panel-symbol">⌂</span>
                </div>
                <div className="form-grid">
                  <label>
                    Listing title
                    <input
                      required
                      maxLength="120"
                      value={landForm.title}
                      onChange={(event) =>
                        setLandForm({ ...landForm, title: event.target.value })
                      }
                      placeholder="Fertile riverside farmland"
                    />
                  </label>
                  <label>
                    Location
                    <input
                      required
                      value={landForm.location}
                      onChange={(event) =>
                        setLandForm({
                          ...landForm,
                          location: event.target.value,
                        })
                      }
                      placeholder="Village, district, state"
                    />
                  </label>
                  <label>
                    Area
                    <input
                      required
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={landForm.area}
                      onChange={(event) =>
                        setLandForm({ ...landForm, area: event.target.value })
                      }
                    />
                  </label>
                  <label>
                    Area unit
                    <input
                      value={landForm.areaUnit}
                      onChange={(event) =>
                        setLandForm({
                          ...landForm,
                          areaUnit: event.target.value,
                        })
                      }
                      placeholder="acres"
                    />
                  </label>
                  <label>
                    Monthly rent (₹)
                    <input
                      required
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={landForm.rent}
                      onChange={(event) =>
                        setLandForm({ ...landForm, rent: event.target.value })
                      }
                    />
                  </label>
                  <label className="full-width">
                    Image URLs
                    <textarea
                      rows="2"
                      value={landForm.imageText}
                      onChange={(event) =>
                        setLandForm({
                          ...landForm,
                          imageText: event.target.value,
                        })
                      }
                      placeholder="Paste up to five image links"
                    />
                  </label>
                  <label className="full-width">
                    About the land
                    <textarea
                      rows="2"
                      value={landForm.description}
                      onChange={(event) =>
                        setLandForm({
                          ...landForm,
                          description: event.target.value,
                        })
                      }
                      placeholder="Soil, water access, facilities and more"
                    />
                  </label>
                </div>
                <button className="button button-green" disabled={busy}>
                  {editingLandId ? "Save changes" : "Publish land listing"}{" "}
                  <span>↗</span>
                </button>
              </form>
            )}
            {lands.length ? (
              <div className="land-grid">
                {lands.map((land) => (
                  <LandCard
                    key={land._id}
                    land={land}
                    user={user}
                    leases={leases}
                    onLease={() =>
                      runAction(
                        () => api.post("/leases", { landId: land._id }),
                        "Lease request sent.",
                      )
                    }
                    onEdit={() => editLand(land)}
                    onDelete={() =>
                      runAction(
                        () => api.delete(`/lands/${land._id}`),
                        "Land listing removed.",
                      )
                    }
                  />
                ))}
              </div>
            ) : (
              <EmptyState
                title="No land listings yet"
                text="Check back soon for new places to grow."
              />
            )}
            {user &&
              ["farmer", "business", "landowner", "admin"].includes(
                user.role,
              ) && (
                <LeaseList
                  leases={leases}
                  user={user}
                  onUpdate={(id, status) =>
                    runAction(
                      () => api.patch(`/leases/${id}`, { status }),
                      `Lease request ${status.toLowerCase()}.`,
                    )
                  }
                />
              )}
            {!user && (
              <AuthPanel
                mode={authMode}
                setMode={setAuthMode}
                form={authForm}
                setForm={setAuthForm}
                onSubmit={submitAuth}
                busy={busy}
              />
            )}
          </section>
        )}

        {tab === "orders" && user && (
          <section className="content-section page-content">
            <PageHeading
              eyebrow="YOUR MARKET ACTIVITY"
              title="Orders"
              text="Follow purchases and harvests moving to customers."
            />
            <div
              className="filter-row"
              role="group"
              aria-label="Filter orders by stage"
            >
              {orderFilters.map(([value, label]) => (
                <button
                  key={value}
                  className={stage === value ? "filter active" : "filter"}
                  aria-pressed={stage === value}
                  onClick={() => setStage(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            {orders.length ? (
              <OrderList orders={orders} user={user} onUpdate={updateOrder} />
            ) : (
              <EmptyState
                title={
                  stage === "all"
                    ? "No orders yet"
                    : stage === "history"
                      ? "No previous orders"
                      : `No ${stage} orders`
                }
                text={
                  stage === "history"
                    ? "Completed, rejected, and cancelled orders will appear here."
                    : "New orders will appear here."
                }
              />
            )}
          </section>
        )}

        {tab === "account" && user && (
          <section className="content-section page-content narrow">
            <PageHeading
              eyebrow="YOUR ACCOUNT"
              title="Your profile"
              text="Keep your contact details up to date."
            />
            <form className="panel" onSubmit={saveProfile}>
              <div className="profile-header">
                <span className="avatar">
                  {user.name.slice(0, 1).toUpperCase()}
                </span>
                <div>
                  <h3>{user.name}</h3>
                  <span className="role-pill">
                    {user.role}
                    {user.role === "business" && user.approved
                      ? " · approved"
                      : ""}
                  </span>
                  <small>{user.email}</small>
                </div>
              </div>
              <div className="form-grid">
                <label>
                  Name
                  <input
                    required
                    maxLength="100"
                    value={profileForm.name}
                    onChange={(event) =>
                      setProfileForm({
                        ...profileForm,
                        name: event.target.value,
                      })
                    }
                  />
                </label>
                <label>
                  Phone
                  <input
                    value={profileForm.phone}
                    onChange={(event) =>
                      setProfileForm({
                        ...profileForm,
                        phone: event.target.value,
                      })
                    }
                  />
                </label>
                <label className="full-width">
                  Location
                  <input
                    value={profileForm.location}
                    onChange={(event) =>
                      setProfileForm({
                        ...profileForm,
                        location: event.target.value,
                      })
                    }
                  />
                </label>
              </div>
              <button className="button button-green">Save profile</button>
            </form>
            <form className="panel" onSubmit={sendComplaint}>
              <span className="eyebrow">WE'RE HERE TO HELP</span>
              <h3>Message the team</h3>
              <label>
                Your message
                <textarea
                  required
                  maxLength="3000"
                  rows="4"
                  value={complaint}
                  onChange={(event) => setComplaint(event.target.value)}
                />
              </label>
              <button className="button button-outline">Send message</button>
            </form>
          </section>
        )}

        {tab === "admin" && user?.role === "admin" && (
          <section className="content-section page-content admin-page">
            <PageHeading
              eyebrow="PLATFORM OVERVIEW"
              title="Administrator dashboard"
              text="Manage marketplace activity, community access, and support."
            />
            <div className="stats-grid">
              <Stat label="Members" value={stats.users} />
              <Stat label="Farmers" value={stats.farmers} />
              <Stat label="Product listings" value={stats.products} />
              <Stat label="Orders" value={stats.orders} />
              <Stat label="Land listings" value={stats.lands} />
              <Stat label="Open messages" value={stats.openComplaints} />
              <Stat
                label="Businesses to approve"
                value={stats.pendingBusinesses}
              />
            </div>
            <AdminUsers
              users={users}
              onUpdate={(id, changes) =>
                runAction(
                  () => api.patch(`/admin/users/${id}`, changes),
                  "User access updated.",
                )
              }
            />
            <div className="admin-block">
              <SectionHeading eyebrow="LATEST ACTIVITY" title="All orders" />
              {orders.length ? (
                <OrderList orders={orders} user={user} onUpdate={updateOrder} />
              ) : (
                <p className="muted">No orders yet.</p>
              )}
            </div>
            <div className="admin-block">
              <SectionHeading
                eyebrow="LISTING OVERSIGHT"
                title="Marketplace products"
              />
              {products.length ? (
                <div className="admin-list">
                  {products.map((product) => (
                    <div className="admin-list-row" key={product._id}>
                      <span>
                        <strong>{product.name}</strong>
                        <small>
                          {product.farmer?.name || "Grower"} ·{" "}
                          {product.quantity} {product.unit}
                        </small>
                      </span>
                      <span className="inline-actions">
                        <button
                          className="text-button"
                          onClick={() => editProduct(product)}
                        >
                          Edit
                        </button>
                        <button
                          className="text-button danger"
                          onClick={() =>
                            runAction(
                              () => api.delete(`/products/${product._id}`),
                              "Product removed.",
                            )
                          }
                        >
                          Remove
                        </button>
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted">No product listings.</p>
              )}
            </div>
            <div className="admin-block">
              <SectionHeading eyebrow="LAND OVERSIGHT" title="Land listings" />
              {lands.length ? (
                <div className="admin-list">
                  {lands.map((land) => (
                    <div className="admin-list-row" key={land._id}>
                      <span>
                        <strong>{land.title}</strong>
                        <small>
                          {land.location} · {land.owner?.name || "Landowner"}
                        </small>
                      </span>
                      <span className="inline-actions">
                        <button
                          className="text-button"
                          onClick={() => editLand(land)}
                        >
                          Edit
                        </button>
                        <button
                          className="text-button danger"
                          onClick={() =>
                            runAction(
                              () => api.delete(`/lands/${land._id}`),
                              "Land listing removed.",
                            )
                          }
                        >
                          Remove
                        </button>
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted">No land listings.</p>
              )}
            </div>
            <div className="admin-block">
              <SectionHeading eyebrow="SUPPORT" title="Community messages" />
              {complaints.length ? (
                <div className="complaint-list">
                  {complaints.map((item) => (
                    <article className="complaint-card" key={item._id}>
                      <div>
                        <strong>{item.user?.name || "Member"}</strong>
                        <small>
                          {item.user?.email} · {dateLabel(item.createdAt)}
                        </small>
                      </div>
                      <p>{item.message}</p>
                      <div className="complaint-footer">
                        <span
                          className={`status-pill ${item.status.toLowerCase()}`}
                        >
                          {item.status}
                        </span>
                        {item.status === "Open" && (
                          <button
                            className="text-button"
                            onClick={() =>
                              runAction(
                                () =>
                                  api.patch(`/admin/complaints/${item._id}`),
                                "Message resolved.",
                              )
                            }
                          >
                            Mark resolved
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="muted">No community messages.</p>
              )}
            </div>
          </section>
        )}
      </main>

      <footer>
        <span className="brand-mark">f</span>
        <span>Growing better connections, one harvest at a time.</span>
        <small>FIELD &amp; FORK · AGRITECH MARKETPLACE</small>
      </footer>

      {selectedProduct && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedProduct(null);
          }}
        >
          <section
            className="checkout-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="checkout-title"
          >
            <button
              className="modal-close"
              aria-label="Close checkout"
              onClick={() => setSelectedProduct(null)}
            >
              ×
            </button>
            <span className="eyebrow">A LITTLE CLOSER TO THE FARM</span>
            <h2 id="checkout-title">Complete your order</h2>
            <p>
              <strong>{selectedProduct.name}</strong> · {quantity}{" "}
              {selectedProduct.unit} ·{" "}
              {money(
                (selectedProduct.deal &&
                new Date(selectedProduct.dealExpiresAt) > new Date()
                  ? selectedProduct.dealPrice
                  : selectedProduct.price) * quantity,
              )}
            </p>
            <form onSubmit={placeOrder}>
              <label>
                Quantity
                <input
                  required
                  type="number"
                  min="1"
                  max={selectedProduct.quantity}
                  step="1"
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                />
              </label>
              <label>
                Delivery address
                <textarea
                  required
                  minLength="5"
                  maxLength="500"
                  rows="3"
                  value={deliveryAddress}
                  onChange={(event) => setDeliveryAddress(event.target.value)}
                  placeholder="Street, town, district"
                />
              </label>
              <button className="button button-green" disabled={busy}>
                {busy ? "Placing order…" : "Place order"}
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

function AuthPanel({ mode, setMode, form, setForm, onSubmit, busy }) {
  const registering = mode === "register";
  return (
    <section className="auth-panel" id="account">
      <div>
        <span className="eyebrow">
          {registering ? "JOIN THE COMMUNITY" : "WELCOME BACK"}
        </span>
        <h2>
          {registering
            ? "Your next chapter starts here."
            : "Sign in to get growing."}
        </h2>
        <p>
          Farmers, buyers, landowners, and businesses — find your place in the
          marketplace.
        </p>
        <button
          className="text-button"
          onClick={() => setMode(registering ? "login" : "register")}
        >
          {registering
            ? "Already have an account? Sign in"
            : "New to Field & Fork? Create an account"}{" "}
          ↗
        </button>
      </div>
      <form onSubmit={onSubmit}>
        {registering && (
          <>
            <label>
              Full name
              <input
                required
                maxLength="100"
                value={form.name}
                onChange={(event) =>
                  setForm({ ...form, name: event.target.value })
                }
              />
            </label>
            <label>
              I am a
              <select
                value={form.role}
                onChange={(event) =>
                  setForm({ ...form, role: event.target.value })
                }
              >
                <option value="customer">Customer</option>
                <option value="farmer">Farmer</option>
                <option value="business">Business buyer</option>
                <option value="landowner">Landowner</option>
              </select>
            </label>
          </>
        )}
        <label>
          Email
          <input
            required
            type="email"
            autoComplete="email"
            value={form.email}
            onChange={(event) =>
              setForm({ ...form, email: event.target.value })
            }
          />
        </label>
        <label>
          Password
          <input
            required
            type="password"
            minLength="8"
            autoComplete={registering ? "new-password" : "current-password"}
            value={form.password}
            onChange={(event) =>
              setForm({ ...form, password: event.target.value })
            }
          />
        </label>
        {registering && (
          <small>
            Business buyers need administrator approval before placing orders.
          </small>
        )}
        <button className="button button-green" disabled={busy}>
          {busy ? "Please wait…" : registering ? "Create account" : "Sign in"}{" "}
          <span>↗</span>
        </button>
      </form>
    </section>
  );
}

function ProductCard({ product, user, onOrder, onEdit, onDelete }) {
  const activeDeal =
    product.deal &&
    product.dealPrice &&
    product.dealExpiresAt &&
    new Date(product.dealExpiresAt) > new Date();
  const canOrder =
    user &&
    ["customer", "business"].includes(user.role) &&
    (user.role !== "business" || user.approved);
  const isOwner =
    user?.role === "farmer" && String(product.farmer?._id) === user.id;
  return (
    <article className="product-card">
      <div className="product-image">
        {product.imageUrls?.[0] ? (
          <img
            src={product.imageUrls[0]}
            alt={product.name}
            loading="lazy"
            onError={(event) => {
              event.currentTarget.style.display = "none";
            }}
          />
        ) : (
          <span className="produce-icon">♧</span>
        )}
        <span className="category-chip">
          {product.category || "Fresh produce"}
        </span>
        {activeDeal && (
          <span className="deal-chip">
            {product.deal} · {product.dealPeriod}
          </span>
        )}
        {!product.quantity && <span className="sold-chip">Out of stock</span>}
      </div>
      <div className="product-body">
        <div className="product-title">
          <div>
            <h3>{product.name}</h3>
            <small>by {product.farmer?.name || "Local grower"}</small>
          </div>
          <div className="price">
            {money(activeDeal ? product.dealPrice : product.price)}
            <small> / {product.unit}</small>
            {activeDeal && <del>{money(product.price)}</del>}
          </div>
        </div>
        <p>
          {product.description ||
            "Freshly grown and shared directly by a local farmer."}
        </p>
        <div className="product-bottom">
          <span>
            {product.quantity} {product.unit} available
          </span>
          {isOwner || user?.role === "admin" ? (
            <span className="inline-actions">
              <button className="text-button" onClick={onEdit}>
                Edit
              </button>
              <button className="text-button danger" onClick={onDelete}>
                Remove
              </button>
            </span>
          ) : canOrder ? (
            <button
              className="button button-dark"
              disabled={!product.quantity}
              onClick={onOrder}
            >
              Order now ↗
            </button>
          ) : user?.role === "business" && !user.approved ? (
            <small>Business account pending approval</small>
          ) : !user ? (
            <small>Sign in as a buyer to order</small>
          ) : null}
        </div>
      </div>
    </article>
  );
}

function LandCard({ land, user, leases, onLease, onEdit, onDelete }) {
  const requested = leases.some(
    (lease) => lease.land?._id === land._id || lease.land === land._id,
  );
  const canRequestLease =
    user?.role === "farmer" ||
    (user?.role === "business" && user.approved);
  const businessApprovalRequired =
    user?.role === "business" && !user.approved;
  return (
    <article className="land-card">
      {land.imageUrls?.[0] ? (
        <img
          className="land-image"
          src={land.imageUrls[0]}
          alt={land.title}
          loading="lazy"
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
        />
      ) : (
        <div className="land-art">⌂</div>
      )}
      <div className="land-body">
        <span className="eyebrow">LAND FOR LEASE</span>
        <h3>{land.title}</h3>
        <p>{land.location}</p>
        <p>
          {land.area} {land.areaUnit} · {money(land.rent)} / month
        </p>
        <small>Listed by {land.owner?.name || "Landowner"}</small>
        {land.description && <p>{land.description}</p>}
        {canRequestLease && (
          <button
            className="button button-green"
            disabled={requested}
            onClick={onLease}
          >
            {requested ? "Request sent" : "Request lease"}
          </button>
        )}
        {businessApprovalRequired && (
          <small>Business account approval is required to request a lease.</small>
        )}
        {(user?.role === "admin" ||
          (user?.role === "landowner" && land.owner?._id === user.id)) && (
          <span className="inline-actions">
            <button className="text-button" onClick={onEdit}>
              Edit
            </button>
            <button className="text-button danger" onClick={onDelete}>
              Remove listing
            </button>
          </span>
        )}
      </div>
    </article>
  );
}

function OrderList({ orders, user, onUpdate }) {
  const canUpdate = ["farmer", "admin"].includes(user.role);
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Product</th>
            <th>{user.role === "farmer" ? "Buyer" : "Grower"}</th>
            {user.role === "admin" && <th>Buyer</th>}
            <th>Quantity</th>
            <th>Total</th>
            <th>Date</th>
            <th>Delivery address</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order._id}>
              <td>
                <strong>{order.productName}</strong>
              </td>
              <td>
                {user.role === "farmer"
                  ? order.buyer?.name || "—"
                  : order.farmer?.name || "—"}
              </td>
              {user.role === "admin" && <td>{order.buyer?.name || "—"}</td>}
              <td>{order.quantity}</td>
              <td>{money(order.total)}</td>
              <td>{dateLabel(order.createdAt)}</td>
              <td className="address-cell">{order.deliveryAddress || "—"}</td>
              <td>
                {canUpdate ? (
                  <select
                    className="status-select"
                    value={order.status}
                    onChange={(event) =>
                      onUpdate(order._id, event.target.value)
                    }
                  >
                    {[
                      "Pending",
                      "Accepted",
                      "Rejected",
                      "Dispatched",
                      "Shipped",
                      "Delivered",
                      "Cancelled",
                    ].map((status) => (
                      <option key={status}>{status}</option>
                    ))}
                  </select>
                ) : (
                  <span className={`status-pill ${order.status.toLowerCase()}`}>
                    {order.status}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LeaseList({ leases, user, onUpdate }) {
  return (
    <div className="admin-block">
      <SectionHeading eyebrow="LEASE ACTIVITY" title="Lease requests" />
      {leases.length ? (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Land</th>
                <th>Location</th>
                <th>{user.role === "landowner" ? "Requester" : "Landowner"}</th>
                <th>Requested</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {leases.map((lease) => (
                <tr key={lease._id}>
                  <td>{lease.land?.title || "Land listing"}</td>
                  <td>{lease.land?.location || "—"}</td>
                  <td>
                    {user.role === "landowner"
                      ? `${lease.farmer?.name || "Unknown"} (${
                          lease.farmer?.role === "business"
                            ? "Business buyer"
                            : "Farmer"
                        })`
                      : lease.land?.owner?.name}
                  </td>
                  <td>{dateLabel(lease.createdAt)}</td>
                  <td>
                    <span
                      className={`status-pill ${lease.status.toLowerCase()}`}
                    >
                      {lease.status}
                    </span>
                  </td>
                  <td>
                    {user.role === "landowner" && lease.status === "Pending" ? (
                      <span className="inline-actions">
                        <button
                          className="text-button"
                          onClick={() => onUpdate(lease._id, "Accepted")}
                        >
                          Accept
                        </button>
                        <button
                          className="text-button danger"
                          onClick={() => onUpdate(lease._id, "Rejected")}
                        >
                          Decline
                        </button>
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">No lease requests yet.</p>
      )}
    </div>
  );
}

function AdminUsers({ users, onUpdate }) {
  return (
    <div className="admin-block">
      <SectionHeading eyebrow="COMMUNITY" title="People on the platform" />
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Role</th>
              <th>Joined</th>
              <th>Access</th>
              <th>Business approval</th>
            </tr>
          </thead>
          <tbody>
            {users.map((person) => (
              <tr key={person._id}>
                <td>
                  <strong>{person.name}</strong>
                </td>
                <td>{person.email}</td>
                <td>
                  <span className="role-pill">{person.role}</span>
                </td>
                <td>{dateLabel(person.createdAt)}</td>
                <td>
                  <button
                    className="text-button"
                    disabled={person.role === "admin"}
                    onClick={() =>
                      onUpdate(person._id, { active: !person.active })
                    }
                  >
                    {person.role === "admin"
                      ? "Administrator"
                      : person.active
                        ? "Deactivate"
                        : "Reactivate"}
                  </button>
                </td>
                <td>
                  {person.role === "business" ? (
                    <button
                      className="text-button"
                      onClick={() =>
                        onUpdate(person._id, { approved: !person.approved })
                      }
                    >
                      {person.approved ? "Revoke approval" : "Approve business"}
                    </button>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PageHeading({ eyebrow, title, text }) {
  return (
    <div className="page-heading">
      <span className="eyebrow">{eyebrow}</span>
      <h1>
        {title}
        <span className="green-dot">.</span>
      </h1>
      <p>{text}</p>
    </div>
  );
}

function SectionHeading({ eyebrow, title }) {
  return (
    <div className="section-heading-small">
      <span className="eyebrow">{eyebrow}</span>
      <h2>{title}</h2>
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <article className="stat-card">
      <span>{label}</span>
      <strong>{value ?? "—"}</strong>
    </article>
  );
}

function EmptyState({ title, text }) {
  return (
    <div className="empty-state">
      <span>✳</span>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}
