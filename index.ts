import { config } from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import express, { type Request, Response, NextFunction } from "express";
import helmet from "helmet";
import cors from "cors";
import { registerRoutes } from "./routes";
import { realTimeCollaborationService } from "./real-time-collaboration-service";

// Get the directory name in ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables from local .env
// Note: In production, these should be set in the environment, not loaded from a file inside the code ideally,
// but dotenv is safe as it won't overwrite existing env vars.
const envPath = path.resolve(__dirname, ".env");
config({ path: envPath });

// Helper log function
function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
  console.log(`${formattedTime} [${source}] ${message}`);
}

const app = express();
app.use(helmet({
  contentSecurityPolicy: false
}));

// CORS Configuration
const frontendUrl = process.env.FRONTEND_URL || "http://localhost:5173";
app.use(cors({
  origin: [frontendUrl, "http://localhost:5173", /\.netlify\.app$/], // Allow specified frontend, localhost, and any netlify app
  credentials: true
}));

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// Request logging middleware
app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }
      if (logLine.length > 80) {
        logLine = logLine.slice(0, 79) + "…";
      }
      log(logLine);
    }
  });

  next();
});

(async () => {
  const server = await registerRoutes(app);

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";
    console.error("Unhandled Error:", err);
    res.status(status).json({ message });
  });

  // Use PORT from environment, default to 5000
  const port = parseInt(process.env.PORT || "5000", 10);
  const host = "0.0.0.0"; // Always listen on all interfaces for Render

  // Initialize Real-time Collaboration Service
  realTimeCollaborationService.initialize(server);

  server.listen(
    { port, host },
    () => {
      log(`🚀 Server running at http://${host}:${port}`);
      log(`🌍 CORS allowed origin: ${frontendUrl}`);
    }
  );
})();
