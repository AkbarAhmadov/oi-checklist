import { db } from '@db';
import { FastifyInstance } from 'fastify';
import createError from 'http-errors';

export async function submit(app: FastifyInstance) {
  const schema = {
    body: {
      type: 'object',
      required: ['token', 'scores'],
      properties: {
        token: { type: 'string' },
        scores: {
          type: 'array',
          items: {
            type: 'number',
            minimum: 0,
            maximum: 100
          }
        }
      }
    }
  };
  app.post<{ Body: { token: string, scores: number[] } }>('/submit', { schema }, async (req) => {
    const { token, scores } = req.body;
    const session = await db.session.findUnique({ where: { id: token } });
    if (!session) {
      throw createError.Unauthorized('Invalid token');
    }
    const userId = session.userId;
    let activeContest = await db.activeVirtualContest.findUnique({
      where: { userId },
      include: {
        contest: {
          include: {
            problems: {
              include: { problem: { include: { userProblemsData: { where: { userId } } } } }
            }
          }
        },
        submissions: { orderBy: { time: 'asc' } }
      }
    });
    if (!activeContest) {
      throw createError.NotFound('No active virtual contest exists!');
    }
    // if endedAt is null then this endpoint wasn't meant to be called
    if (!activeContest.endedAt) {
      throw createError.BadRequest('Contest not ended yet');
    }
    // "national security check"
    if (activeContest.autosynced) {
      throw createError.Forbidden(`You can't manaully modify scores for autosynced contests!`);
    }
    const n = activeContest.contest.problems.length;
    if (scores.length != n) {
      throw createError.BadRequest(`You must specify exactly ${n} scores`);
    }
    const score = scores.reduce((a, b) => a + b);
    let data = {
      userId,
      contestId: activeContest.contestId,
      startedAt: activeContest.startedAt,
      endedAt: activeContest.endedAt,
      score,
      perProblemScores: scores
    };
    // move the contest
    const contest = await db.userVirtualContest.create({ data });
    // scores entered while the contest was running were stored as submissions; where the final
    // score differs from the last live entry, record the correction at the end time
    const lastLive: Record<number, number> = {};
    for (const s of activeContest.submissions) {
      lastLive[s.contestProblemId] = s.score;
    }
    for (const p of activeContest.contest.problems) {
      const final = scores[p.problemIndex];
      if (final != (lastLive[p.id] ?? 0)) {
        await db.virtualSubmission.create({
          data: { activeVirtualContestUserId: userId, contestProblemId: p.id, time: activeContest.endedAt, score: final, subtaskScores: [final] }
        });
      }
    }
    await db.virtualSubmission.updateMany({
      where: { activeVirtualContestUserId: userId },
      data: { virtualContestId: contest.id, activeVirtualContestUserId: null }
    });
    // custom contests update the main checklist here, keeping the higher of the existing and contest score
    // (official manual contests are updated by the frontend with the entered scores, as before)
    if (activeContest.contest.ownerId != null) {
      for (const p of activeContest.contest.problems) {
        const existing = p.problem.userProblemsData[0];
        const best = Math.max(existing?.score ?? 0, scores[p.problemIndex]);
        const status = best == 100 ? 2 : best > 0 ? 1 : existing?.status ?? 0;
        await db.userProblemData.upsert({
          where: { userId_problemId: { userId, problemId: p.problemId } },
          create: { userId, problemId: p.problemId, score: best, status },
          update: { score: best, status }
        });
      }
    }
    await db.activeVirtualContest.delete({ where: { userId } });
    return { success: true };
  });
}