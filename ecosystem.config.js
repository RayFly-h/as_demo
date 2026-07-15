// PM2 部署配置：分别托管后端(FastAPI)与前端(Next.js)
// 用法见 README「Linux 服务器部署（PM2）」
module.exports = {
  apps: [
    {
      name: "atoms-backend",
      cwd: "./backend",
      // 用 venv 里的 uvicorn，确保依赖可用
      script: ".venv/bin/uvicorn",
      args: "app.main:app --host 127.0.0.1 --port 8000",
      interpreter: "none",
      autorestart: true,
    },
    {
      name: "atoms-frontend",
      cwd: "./frontend",
      script: "node_modules/.bin/next",
      args: "start -p 3001",
      interpreter: "none",
      autorestart: true,
      env: { NODE_ENV: "production", BASE_PATH: "/atoms_demo" },
    },
  ],
};
