XO Online — Full Real Project (Starter)
======================================

This package contains a fully rebuilt starter app for a real online Tic-Tac-Toe (XO) site,
with a production-quality backend that uses PostgreSQL and Cloudinary for avatar uploads,
JWT authentication, friends/invites, Socket.IO real-time matches, and a React + Vite frontend.

Structure
---------
- backend/  (Express + Socket.IO + PostgreSQL + Cloudinary)
- frontend/ (React + Vite)
- migrations/ (SQL file to create tables)
- README contains step-by-step deployment instructions for Railway (backend + Postgres) and Vercel (frontend).

Important: Before deploying you must add environment variables (Railway variables):
- DATABASE_URL  (Postgres connection string)
- JWT_SECRET
- CLOUDINARY_CLOUD_NAME
- CLOUDINARY_API_KEY
- CLOUDINARY_API_SECRET
- OPTIONAL: REDIS_URL (if you want Redis presence/adapter)
