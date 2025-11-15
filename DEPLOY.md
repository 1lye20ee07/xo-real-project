STEP-BY-STEP DEPLOY (Railway backend + Postgres, Vercel frontend)
================================================================

1) Push code to GitHub
----------------------
- Create a new repository on GitHub and push the entire folder (xo-real-project).
- Example:
  git init
  git add .
  git commit -m "initial"
  git branch -M main
  git remote add origin <your-repo-url>
  git push -u origin main

2) Deploy backend on Railway
----------------------------
- Create Railway project (https://railway.app).
- Choose 'Deploy from GitHub' and select the backend folder in your repo.
- Railway will ask for Environment Variables. Add:
  - DATABASE_URL = (Railway Postgres URL or your provided DB)
  - JWT_SECRET = (use the secret provided or your own)
  - CLOUDINARY_CLOUD_NAME
  - CLOUDINARY_API_KEY
  - CLOUDINARY_API_SECRET
  - (optional) REDIS_URL
- After deployment, open the backend service URL (e.g. https://your-backend.up.railway.app)

3) Run migrations on Railway Postgres
------------------------------------
- In Railway, open the Postgres plugin, go to SQL, and paste the file migrations/001_init.sql and Run it.
- Tables will be created.

4) Add Cloudinary credentials
-----------------------------
- Create a free Cloudinary account (cloudinary.com)
- In Railway Variables, add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET.

5) Deploy frontend on Vercel
---------------------------
- Go to Vercel (https://vercel.com) and create a new project from your GitHub repo.
- Choose the frontend folder as the project root.
- Add Environment Variables in Vercel:
  - VITE_API_URL = https://your-backend.up.railway.app
  - VITE_WS_URL = https://your-backend.up.railway.app
- Deploy. After deployment you will get a frontend URL.

6) Test live
------------
- Open frontend URL in two different browsers or devices.
- Create accounts, add each other by id8 or username, and press 'play with friend'.

7) Notes & next steps
---------------------
- For production-scale presence and Socket.IO scaling, use Redis and socket.io-redis adapter.
- Secure JWT secret and enable HTTPS (Railway + Vercel provide HTTPS).
- Backup your Postgres regularly.
