import { db } from '@db';
import { FastifyInstance } from 'fastify';
import createError from 'http-errors';
import { addMinutes } from 'date-fns';

// Records a manually entered score for a problem while a (non autosynced) virtual contest is running.
// Each call is stored as a submission so the post-contest timeline/graphs work like for synced contests;
// the latest entry per problem is the current score.
export async function score(app: FastifyInstance) {
  const schema = {
    body: {
      type: 'object',
      required: ['token', 'problemIndex', 'score'],
      properties: {
        token: { type: 'string' },
        problemIndex: { type: 'integer', minimum: 0 },
        score: { type: 'number', minimum: 0, maximum: 100 }
      }
    }
  };
  app.post<{ Body: { token: string, problemIndex: number, score: number } }>('/score', { schema }, async (req) => {
    const { token, problemIndex, score } = req.body;
    const session = await db.session.findUnique({ where: { id: token } });
    if (!session) {
      throw createError.Unauthorized('Invalid token');
    }
    const userId = session.userId;
    const activeContest = await db.activeVirtualContest.findUnique({
      where: { userId },
      include: { contest: { include: { problems: true } } }
    });
    if (!activeContest) {
      throw createError.NotFound('No active virtual contest exists');
    }
    if (activeContest.autosynced) {
      throw createError.Forbidden(`You can't manually enter scores for autosynced contests`);
    }
    const now = new Date();
    const deadline = addMinutes(activeContest.startedAt, activeContest.contest.duration);
    if (activeContest.endedAt || now > deadline) {
      throw createError.BadRequest('The contest is over; enter your final scores instead');
    }
    const problem = activeContest.contest.problems.find(p => p.problemIndex == problemIndex);
    if (!problem) {
      throw createError.BadRequest('Invalid problem index');
    }
    await db.virtualSubmission.create({
      data: {
        activeVirtualContestUserId: userId,
        contestProblemId: problem.id,
        time: now,
        score,
        subtaskScores: [score]
      }
    });
    return { success: true };
  });
}
