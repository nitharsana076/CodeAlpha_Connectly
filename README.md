# Connectly Social Media Platform

Connectly is a full-stack social media web application built with **HTML, CSS, Vanilla JavaScript, Node.js, Express.js, and MySQL**. Users can register and log in, publish posts to a community News Feed, like/unlike and comment on posts, manage their user profile and bio, search and follow/unfollow other users, and receive real-time activity notifications.

---

## Features

- **User Authentication**: Registration and login forms with input validation, bcrypt password hashing (`saltRounds = 10`), and persistent client session state via `localStorage`.
- **News Feed & Post Composer**: Create posts and browse the community feed ordered newest-first, complete with live like counts, comment counts, and timestamps.
- **Likes & Comments**: Like or unlike posts (`POST`/`DELETE`) and expand inline comment threads to read or submit comments.
- **User Profiles & Bio Editing**: View your profile (username, email, bio, avatar/initial fallback, follower/following counts, and authored posts) and edit your bio (`PUT /api/users/:id`).
- **User Discovery & Follow System**: Search users by username or email, view other users' profiles, and follow or unfollow them.
- **Notifications & Activity Center**: Automatic MySQL-persisted notifications for likes, comments, and follows (skipping self-notifications), unread badge count in the navigation bar, and automatic mark-as-read when opened.
- **Responsive Modern UI**: Sticky frosted-glass navigation bar, custom Connectly SVG branding, hover/focus transitions, and responsive layouts across desktop, tablet, and mobile viewports.

---

## Technologies Used

- **Frontend**: HTML5, CSS3 (CSS Variables, Flexbox, Grid, Media Queries), Vanilla JavaScript (`fetch`, `localStorage`)
- **Backend**: Node.js, Express.js 5 (`cors`, `dotenv`)
- **Database**: MySQL (`mysql2/promise` connection pool)
- **Security**: `bcrypt` for password hashing

---

## Project Folder Structure

```text
CodeAlpha_Connectly/
├── .gitignore
├── README.md
├── backend/
│   ├── .env.example
│   ├── .gitignore
│   ├── database.sql
│   ├── db.js
│   ├── package.json
│   ├── package-lock.json
│   ├── server.js
│   ├── controllers/
│   │   ├── authController.js
│   │   ├── commentsController.js
│   │   ├── followController.js
│   │   ├── likeController.js
│   │   ├── notificationController.js
│   │   ├── postController.js
│   │   └── userController.js
│   ├── middleware/
│   │   └── authMiddleware.js
│   └── routes/
│       ├── authRoutes.js
│       ├── commentsRoutes.js
│       ├── followRoutes.js
│       ├── likeRoutes.js
│       ├── notificationRoutes.js
│       ├── postRoutes.js
│       └── userRoutes.js
└── frontend/
    ├── config.js
    ├── index.html
    ├── script.js
    └── style.css
```

---

## Installation & Setup

### Prerequisites

- [Node.js](https://nodejs.org/) (v18+ recommended)
- [MySQL Server](https://dev.mysql.com/downloads/) (v8.0+ recommended)

### 1. Clone the Repository

```bash
git clone <your-github-repo-url>
cd CodeAlpha_Connectly
```

### 2. Install Backend Dependencies

```bash
cd backend
npm install
```

### 3. Configure MySQL Database

1. Start your MySQL server.
2. Run the schema file [`backend/database.sql`](backend/database.sql) to create the `connectly_db` database and all 6 tables (`users`, `posts`, `comments`, `likes`, `followers`, `notifications`):

```bash
mysql -u root -p < database.sql
```

*(You can also open `backend/database.sql` in MySQL Workbench and execute the script.)*

### 4. Configure Environment Variables

Create `backend/.env` from the provided template [`backend/.env.example`](backend/.env.example):

```bash
# On Windows PowerShell
Copy-Item .env.example .env

# On macOS / Linux
cp .env.example .env
```

Edit `backend/.env` with your local MySQL credentials and token secret:

```env
PORT=5000
NODE_ENV=development
AUTH_SECRET=replace_with_a_long_random_secret_string
CORS_ORIGIN=http://localhost:5500,http://127.0.0.1:5500
DB_HOST=localhost
DB_PORT=3306
DB_USER=your_mysql_username
DB_PASSWORD=your_mysql_password
DB_NAME=connectly_db
```

> **Note:** `backend/.env` is excluded by `.gitignore` and must never be committed to Git.

---

## Running the Application

### Start the Backend Server

From inside `CodeAlpha_Connectly/backend`:

```bash
# Production start
npm start

# Development start (auto-restart with nodemon)
npm run dev
```

The API server runs at `http://localhost:5000`. Verify it is up by visiting `http://localhost:5000/api/health`.

### Run the Frontend

Serve the `CodeAlpha_Connectly/frontend` directory with any static server, or open `frontend/index.html` directly in your browser:

```bash
# Example using Node's built-in / npx static server from CodeAlpha_Connectly/frontend
npx serve .
```

The frontend automatically defaults to `http://localhost:5000/api` when opened locally (`localhost`, `127.0.0.1`, or `file://`). For production, set `API_URL` in `frontend/config.js`.

---

## Online Deployment Guide

Connectly separates cleanly into three independently deployable layers:

### Recommended Hosting Options

| Layer | Recommended Platforms | Notes |
| :--- | :--- | :--- |
| **MySQL Database** | **Aiven for MySQL** (free tier), **Railway MySQL**, **TiDB Cloud**, or **DigitalOcean Managed MySQL** | Managed MySQL 8+ with SSL support (`DB_SSL=true`) |
| **Backend (Node.js / Express)** | **Render**, **Railway**, **Fly.io**, or **DigitalOcean App Platform** | Root directory: `backend`, Start command: `npm start` |
| **Frontend (Static HTML/CSS/JS)** | **Netlify**, **Vercel**, **Cloudflare Pages**, or **GitHub Pages** | Publish directory: `frontend`, no build step required |

---

### Step 1: Deploy the MySQL Database

1. Create a MySQL 8 database on your chosen cloud database provider (e.g., Aiven or Railway).
2. Copy the connection details (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` or `DATABASE_URL`).
3. Import the schema from [`backend/database.sql`](backend/database.sql) into your cloud database using MySQL Workbench or the MySQL CLI:
   ```bash
   mysql -h <DB_HOST> -P <DB_PORT> -u <DB_USER> -p < backend/database.sql
   ```

### Step 2: Deploy the Express Backend

1. Push your `CodeAlpha_Connectly` project to GitHub (making sure `backend/.env` is excluded).
2. Create a new **Web Service** on **Render** (or **Railway**) connected to your GitHub repository:
   - **Root Directory**: `backend`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
3. Add the following **Environment Variables** in your hosting dashboard (never commit these to Git):
   - `NODE_ENV=production`
   - `AUTH_SECRET=<long-random-secret-string>` *(required in production to keep JWT tokens valid across restarts)*
   - `CORS_ORIGIN=https://your-frontend-domain.netlify.app` *(update once Step 3 finishes; comma-separate multiple allowed origins)*
   - `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` *(or `DATABASE_URL`)*
   - `DB_SSL=true` *(if required by your cloud MySQL provider; set `DB_SSL_REJECT_UNAUTHORIZED=false` only if your provider uses a self-signed certificate)*
   - *(Note: `PORT` is automatically injected by most platforms like Render and Railway.)*
4. Deploy and verify `https://<your-backend-domain>/api/health` returns `"status": "ok"` and `"database": "connected"`.

### Step 3: Deploy the Static Frontend

1. Open [`frontend/config.js`](frontend/config.js) and set `API_URL` to your deployed backend API URL (must end with `/api`):
   ```javascript
   window.CONNECTLY_CONFIG = window.CONNECTLY_CONFIG || {
       API_URL: 'https://your-backend-service.onrender.com/api'
   };
   ```
   *(Alternatively, set the URL in the `<meta name="connectly-api-url" content="...">` tag in `frontend/index.html`.)*
2. Commit and push the `frontend/config.js` update (or deploy directly via drag-and-drop / CLI).
3. On **Netlify** / **Vercel** / **Cloudflare Pages**:
   - **Publish / Output Directory**: `frontend`
   - **Build Command**: *(leave blank — static HTML/CSS/JS)*
4. Copy your deployed frontend URL (e.g., `https://connectly-app.netlify.app`) and set it as `CORS_ORIGIN` on your backend service, then restart/redeploy the backend if needed.

---

## API Endpoint Documentation

Base URL: `http://localhost:5000/api`

> **Authentication:** `POST /auth/register` and `POST /auth/login` return a signed HS256 JWT authentication `token` alongside the `user` object. All protected endpoints (marked **Auth required** below) require the HTTP header:
>
> ```http
> Authorization: Bearer <token>
> ```

### Health Check

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Returns `{ "message": "Connectly API is running", "status": "ok", "database": "connected" }` |

### Authentication (`/api/auth`)

| Method | Endpoint | Body | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/auth/register` | `{ username, email, password }` | Registers a new user (username 3–50 chars, valid email, password ≥ 6 chars) and returns `{ message, token, user }` |
| `POST` | `/auth/login` | `{ email, password }` | Authenticates a user and returns `{ message, token, user }` with safe `user` fields (`user_id`, `username`, `email`, `bio`) |

### Users & Profiles (`/api/users`)

| Method | Endpoint | Auth | Query / Body | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/users` | Optional | Query: `q`, `viewer_id` | Searches users by username or email (returns up to 25 users with counts & `is_following`) |
| `GET` | `/users/:id` | Optional | Query: `viewer_id` | Fetches user profile, follower/following counts, `is_following`, and user's posts (`email` included only for own authenticated profile) |
| `PUT` | `/users/:id` | **Auth required** | Body: `{ username?, bio? }` | Updates the authenticated user's own username and/or bio (max 500 chars) |

### Followers (`/api/users`)

| Method | Endpoint | Auth | Body | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/users/:userId/follow` | **Auth required** | `{ follower_id? }` | Follows target `:userId` as the authenticated user and creates a follow notification |
| `DELETE` | `/users/:userId/follow` | **Auth required** | `{ follower_id? }` | Unfollows target `:userId` as the authenticated user |

### Posts (`/api/posts`)

| Method | Endpoint | Auth | Query / Body | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/posts` | Optional | Query: `viewer_id` | Fetches all posts newest-first with `like_count`, `comment_count`, and `is_liked` |
| `POST` | `/posts` | **Auth required** | Body: `{ user_id?, content, image_url? }` | Creates a new post as the authenticated user |

### Likes (`/api/posts`)

| Method | Endpoint | Auth | Body | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/posts/:postId/like` | **Auth required** | `{ user_id? }` | Likes a post as the authenticated user and notifies the post author |
| `DELETE` | `/posts/:postId/like` | **Auth required** | `{ user_id? }` | Unlikes a post as the authenticated user |

### Comments (`/api/posts`)

| Method | Endpoint | Auth | Body | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/posts/:postId/comments` | Public | — | Fetches comments for a post ordered oldest-first |
| `POST` | `/posts/:postId/comments` | **Auth required** | `{ user_id?, comment_text }` | Adds a comment as the authenticated user and notifies the post author |

### Notifications (`/api/notifications`)

| Method | Endpoint | Auth | Query / Body | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/notifications` | **Auth required** | Query: `user_id?` | Fetches up to 50 recent notifications and `unread_count` for the authenticated user |
| `GET` | `/notifications/:userId` | **Auth required** | — | Alternative route to fetch notifications for the authenticated user |
| `PUT` / `PATCH` | `/notifications/read` | **Auth required** | Body: `{ user_id?, notification_id? }` | Marks one or all notifications as read for the authenticated user and returns updated `unread_count` |
