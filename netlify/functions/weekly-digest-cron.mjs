// Monday 09:00 IST (03:30 UTC): runs the same digest handler, authenticated with CRON_SECRET.
import { GET } from '../../api/weekly-digest.js';

export default async () => {
  await GET(new Request('http://cron/api/weekly-digest', { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }));
};

export const config = { schedule: '30 3 * * 1' };
