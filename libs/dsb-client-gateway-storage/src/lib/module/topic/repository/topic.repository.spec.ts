import { TopicRepository } from './topic.repository';

type Call = { method: string; args: unknown[] };

const createQueryBuilderMock = (calls: Call[]) => {
  const qb: Record<string, jest.Mock> = {};

  for (const method of [
    'select',
    'distinctOn',
    'where',
    'andWhere',
    'orderBy',
    'limit',
    'offset',
  ]) {
    qb[method] = jest.fn((...args: unknown[]) => {
      calls.push({ method, args });

      return qb;
    });
  }

  qb.execute = jest.fn().mockResolvedValue([]);
  qb.getQueryAndParameters = jest.fn(() => ['SELECT 1', []]);
  qb.skip = jest.fn(() => qb);
  qb.take = jest.fn(() => qb);

  return qb;
};

class TestTopicRepository extends TopicRepository {
  public calls: Call[] = [];

  constructor() {
    super({ createEntityManager: () => ({}) } as never);
  }

  public createQueryBuilder(): never {
    return createQueryBuilderMock(this.calls) as never;
  }

  public latestVersionsQuery(owner: string, name: string, tags: string[]) {
    return this.getLatestVersionsQuery(owner, name, tags);
  }
}

describe('TopicRepository', () => {
  describe('tags filter', () => {
    it('passes tag values as parameters instead of writing them into the SQL', () => {
      const repository = new TestTopicRepository();
      const maliciousTag = "x%' OR 1=1 --";

      repository.latestVersionsQuery(undefined, undefined, [
        'meter',
        maliciousTag,
      ]);

      const tagCall = repository.calls.find(
        (call) =>
          call.method === 'andWhere' &&
          String(call.args[0]).includes('tags')
      );

      expect(tagCall).toBeDefined();

      const [sql, parameters] = tagCall.args as [string, Record<string, string>];

      expect(sql).not.toContain(maliciousTag);
      expect(sql).not.toContain('meter');
      expect(sql).toContain(':tag0');
      expect(sql).toContain(':tag1');
      expect(parameters).toEqual({
        tag0: '%meter%',
        tag1: `%${maliciousTag}%`,
      });
    });

    it('matches tags regardless of letter case', () => {
      const repository = new TestTopicRepository();

      repository.latestVersionsQuery(undefined, undefined, ['Meter']);

      const tagCall = repository.calls.find(
        (call) =>
          call.method === 'andWhere' &&
          String(call.args[0]).includes('tags')
      );

      expect(String(tagCall.args[0])).toContain('ILIKE');
    });

    it('adds no tag condition when no tags are given', () => {
      const repository = new TestTopicRepository();

      repository.latestVersionsQuery('owner.apps.org.iam.ewc', undefined, []);

      expect(
        repository.calls.some((call) => String(call.args[0]).includes('tags'))
      ).toBe(false);
    });
  });

  describe('keyword search', () => {
    it('matches the name regardless of letter case', async () => {
      const repository = new TestTopicRepository();

      await repository.getTopicsAndCountSearch(5, 'Meter', undefined, 1);

      const whereCall = repository.calls.find((call) => call.method === 'where');

      expect(whereCall.args).toEqual([
        't.name ilike :name',
        { name: '%Meter%' },
      ]);
    });

    it('counts names regardless of letter case', async () => {
      const repository = new TestTopicRepository();
      repository.query = jest.fn().mockResolvedValue([{ count: '0' }]);

      await repository.getTopicsCountSearch('Meter', undefined);

      const whereCall = repository.calls.find((call) => call.method === 'where');

      expect(whereCall.args).toEqual([
        't.name ilike :name',
        { name: '%Meter%' },
      ]);
    });
  });

  describe('getLatest() with tags', () => {
    it('uses the case-insensitive tag filter', async () => {
      const repository = new TestTopicRepository();

      await repository.getLatest(5, undefined, 'owner.apps.org.iam.ewc', 1, [
        'METER',
      ]);

      const tagCall = repository.calls.find(
        (call) =>
          call.method === 'andWhere' && String(call.args[0]).includes('tags')
      );

      expect(String(tagCall.args[0])).toContain('ILIKE :tag0');
      expect(tagCall.args[1]).toEqual({ tag0: '%METER%' });
    });
  });
});
