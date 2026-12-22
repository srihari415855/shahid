import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './lib/prisma.js';

const app = createApp();

const irrigationTimerCompletion = setInterval(() => {
  void prisma.irrigationPlan.updateMany({
    where: { status: 'RUNNING', endsAt: { lte: new Date() } },
    data: { status: 'COMPLETED', completedAt: new Date() },
  }).catch(() => {
    console.error('Could not update expired irrigation timers.');
  });
}, 5000);
irrigationTimerCompletion.unref();

app.listen(env.port, () => {
  console.log(`AGRINEX backend running on http://localhost:${env.port}`);
});
