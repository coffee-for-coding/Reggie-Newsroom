import express from "express";
import cors from "cors";
import "dotenv/config";
import { storiesRouter } from "./routes/stories.js";
import { regionRouter } from "./routes/region.js";
import { categoriesRouter } from "./routes/categories.js";
import { worldRouter } from "./routes/world.js";
import { refreshRouter } from "./routes/refresh.js";
import { startScheduler } from "../orchestrator/scheduler.js";

const app = express();
app.use(cors());
app.use(express.json());

app.use("/api/stories", storiesRouter);
app.use("/api/region", regionRouter);
app.use("/api/categories", categoriesRouter);
app.use("/api/world", worldRouter);
app.use("/api/refresh", refreshRouter);

app.get("/api/health", (_req, res) => res.json({ ok: true }));

const port = Number(process.env.PORT ?? 4000);
app.listen(port, () => {
  console.log(`reggie-newsroom server listening on :${port}`);
  startScheduler();
});
