// Workers Free allows very few cron triggers per account: one hourly trigger
// performs the frequent delivery job, and the daily jobs when its hour matches
// the upstream Vercel schedule (05:00 and 17:00 UTC).
function endpointsFor(event) {
  const hour = new Date(event.scheduledTime).getUTCHours();
  const paths = ["/api/cron/push-deliveries"];
  if (hour === 5) paths.push("/api/cron/open-cycles", "/api/cron/draft-reminders");
  if (hour === 17) paths.push("/api/cron/draft-reminders");
  return paths;
}

const worker = {
  async scheduled(event, env, ctx) {
    const base = env.APP_BASE_URL?.replace(/\/$/, "");
    const secret = env.CRON_SECRET;
    const paths = endpointsFor(event);
    if (!base || !secret || paths.length === 0) return;
    ctx.waitUntil(Promise.all(paths.map(async (path) => {
      const response = await fetch(`${base}${path}`, {
        headers: { authorization: `Bearer ${secret}` },
      });
      if (!response.ok) console.error(`cron ${path} failed: ${response.status}`);
    })));
  },
};

export default worker;
