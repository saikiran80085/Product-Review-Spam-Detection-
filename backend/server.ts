import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { getDb } from '../database/db.ts';
import { getLoadedArtifact } from './ml/classifier.ts';
import { apiRouter } from './routes/api.ts';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT ?? 3000);

  app.use(express.json({ limit: '10mb' }));
  app.use('/api', apiRouter);

  // Initialize SQLite database & load/train multi-dataset ML pipeline on startup
  getDb();
  const { artifact } = getLoadedArtifact();
  console.log(
    `[ML Ready] Trained on ${artifact.metrics.totalSamples} multi-dataset reviews | Best: ${artifact.metrics.bestModel} (${(artifact.metrics.bestAccuracy * 100).toFixed(1)}%)`
  );

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
