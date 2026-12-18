import { db } from '@db';
import { FastifyInstance } from 'fastify';
import createError from 'http-errors';
import type { ActiveVirtualContest, Contest, UserVirtualContest } from '@prisma/client';

export async function summary(app: FastifyInstance) {
  const schema = {
    body: {
      type: 'object',
      required: ['token'],
      properties: {
        token: { type: 'string' }
      }
    }
  };
  app.post<{ Body: { token: string } }>('/summary', { schema }, async (req) => {
    const { token } = req.body;
    const session = await db.session.findUnique({ where: { id: token } });
    if (!session) {
      throw new createError.Unauthorized('Invalid token');
    }

    const user = await db.user.findUnique({
      where: { id: session.userId },
      include: {
        activeVirtualContest: {
          include: {
            contest: true,
            submissions: { orderBy: { time: 'asc' } }
          }
        },
        virtualContests: {
          include: { contest: true },
          orderBy: { endedAt: 'desc' }
        }
      }
    });

    // official contests, plus the user's own custom contests (with the problem details the
    // frontend can't infer from the contest's source/year for those)
    const contests: Contest[] = [
      ...await db.contest.findMany({ where: { ownerId: null }, include: { problems: true } }),
      ...await db.contest.findMany({
        where: { ownerId: session.userId },
        include: {
          problems: {
            orderBy: { problemIndex: 'asc' },
            include: {
              problem: {
                select: { id: true, name: true, source: true, year: true, number: true, extra: true, problemLinks: { select: { platform: true, url: true } } }
              }
            }
          }
        }
      })
    ];

    interface Virtual {
      activeContest?: ActiveVirtualContest;
      completedContests?: string[];
      contests?: Contest[];
      recent?: UserVirtualContest[]
    };
    let data: Virtual = {};

    // active contest
    data.activeContest = user.activeVirtualContest ?? null;
    // completed contests
    data.completedContests = user.virtualContests.map(i => `${i.contest.name}|${i.contest.stage}`);
    // all contests
    data.contests = contests;
    // recent contests
    data.recent = user.virtualContests.slice(0, 3);

    return data;
  });
}