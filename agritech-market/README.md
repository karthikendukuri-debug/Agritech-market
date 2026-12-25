# AgriTech Market

A responsive agriculture marketplace built with React, Express, and MongoDB. It supports farmers, customers, approved business buyers, landowners, and administrators.

## Requirements

- Node.js 20.19 or newer
- MongoDB (local or hosted)

## Run locally

1. Copy `backend/.env.example` to `backend/.env`.
2. Set `JWT_SECRET` to a unique random value of at least 32 characters.
3. Set `MONGO_URI` to a MongoDB account scoped to the `agritech_market` database.
4. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` to bootstrap the first application administrator. Use a unique password of at least 12 characters.
5. From this folder, run:

   ```powershell
   npm install
   npm run dev
   ```

Open `http://localhost:5173`. The frontend proxies API calls to the local backend on port 5000, avoiding browser CORS/network errors during development. For a deployed frontend, set `VITE_API_URL` to the public API origin and configure that API's `FRONTEND_URL` to the frontend origin.

## MongoDB access

The browser never connects directly to MongoDB. It calls the authenticated API, and the API connects using `MONGO_URI`. If you want the website's database account to administer this application's database, create a user scoped only to `agritech_market` (self-managed MongoDB):

```javascript
use agritech_market
db.createUser({
  user: "agritechAdmin",
  pwd: passwordPrompt(),
  roles: [{ role: "dbOwner", db: "agritech_market" }]
})
```

Set `MONGO_URI` in `backend/.env` to a connection string for that user. For MongoDB Atlas, grant the service user `readWrite` and, only if needed for index management, `dbAdmin` on `agritech_market`. Do not grant cluster-wide `root` or `readWriteAnyDatabase` to the website connection. The app's own administrator account manages every marketplace collection through authenticated administrator endpoints; MongoDB credentials remain server-side.

The application administrator can manage users, listings, orders, land, lease requests, and complaints through secured administrator endpoints. Administrator credentials are created from backend environment variables and are never exposed to the client.

## Main capabilities

- Role-aware registration, login, profiles, and approval for business buyers.
- Product listings, image URLs, stock, price, and time-limited daily or weekly deals.
- Atomic stock checks when customers place orders.
- Land listings and lease requests from farmers and approved business buyers to landowners.
- Order status management (including a Dispatched status) and received/dispatched/shipped/delivered/history filters.
- Administrator dashboard and record management.
