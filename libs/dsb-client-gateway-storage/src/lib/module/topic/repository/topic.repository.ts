import { Injectable } from '@nestjs/common';
import { DataSource, Repository, SelectQueryBuilder } from 'typeorm';
import { TopicEntity } from '../entity/topic.entity';

@Injectable()
export class TopicRepository extends Repository<TopicEntity> {
  constructor(dataSource: DataSource) {
    super(TopicEntity, dataSource.createEntityManager());
  }

  /**
   * Returns the total count of topics when passed a list of topic ids
   * By default it returns the count of all versions of the return topics
   * @param topicIds Topic ids to find and count
   * @param onlyLatestVersion Only return the latest version for each topic (default: false)
   * @returns {Promise<[TopicEntity[], number]>} Returns all found topics and the total count of all found topics (including all versions by default)
   */
  public async getTopicsAndCountByIds(
    topicIds: string[],
    onlyLatestVersion = false
  ): Promise<[TopicEntity[], number]> {
    const query = this.createQueryBuilder('t');
    query.select('t.*');
    query.where('t.id IN (:...topicIds)', { topicIds });
    query.orderBy('t.id,t.version', 'DESC');
    if (onlyLatestVersion) {
      query.distinctOn(['t.id']);
    }
    const result = await query.execute();
    return [
      result.map((rawEntity) => {
        return {
          name: rawEntity.name,
          schemaType: rawEntity.schemaType,
          tags: JSON.parse(rawEntity.tags),
          owner: rawEntity.owner,
          schema: JSON.parse(rawEntity.schema),
          id: rawEntity.id,
          version: rawEntity.version,
        };
      }),
      result.length,
    ];
  }

  public async getTopicsAndCountSearch(
    limit: number,
    name: string,
    owner: string,
    page: number
  ): Promise<TopicEntity[]> {
    const query = this.createQueryBuilder('t');
    query.select('t.*');
    query.distinctOn(['t.id']);
    query.where('t.name ilike :name', { name: `%${name}%` });
    query.limit(limit).offset(limit * (page - 1));
    if (owner) {
      query.andWhere('t.owner = :owner', { owner: owner });
    }
    query.orderBy('t.id,t.version', 'DESC');
    const result = await query.execute();
    return result.map((rawEntity) => {
      return {
        name: rawEntity.name,
        schemaType: rawEntity.schemaType,
        tags: JSON.parse(rawEntity.tags),
        owner: rawEntity.owner,
        schema: JSON.parse(rawEntity.schema),
        id: rawEntity.id,
        version: rawEntity.version,
      };
    });
  }

  public async getTopicsCountSearch(
    name: string,
    owner: string
  ): Promise<number> {
    const subQuery = this.createQueryBuilder('t');
    subQuery.select('t.*');
    subQuery.distinctOn(['t.id']);
    subQuery.where('t.name ilike :name', { name: `%${name}%` });
    if (owner) {
      subQuery.andWhere('t.owner = :owner', { owner: owner });
    }

    const [query, params] = subQuery.getQueryAndParameters();

    const result = await this.query(
      `SELECT COUNT(*) as count FROM (${query}) t`,
      params
    );

    if (Array.isArray(result) && result.length) {
      return +result[0].count;
    }

    return 0;
  }

  public async getCountOfLatest(
    name: string,
    owner: string,
    tags: string[]
  ): Promise<number> {
    const subQuery = this.getLatestVersionsQuery(owner, name, tags);

    const [query, params] = subQuery.getQueryAndParameters();

    const result = await this.query(
      `SELECT COUNT(*) as count FROM (${query}) t`,
      params
    );

    if (Array.isArray(result) && result.length) {
      return +result[0].count;
    }

    return 0;
  }

  public async getOne(
    name: string,
    owner: string
  ): Promise<TopicEntity | null> {
    const query: TopicEntity[] = await this.getLatest(
      1,
      name,
      owner,
      1,
      undefined
    );

    if (!query.length) {
      return null;
    }

    return query[0];
  }

  public async getLatest(
    limit: number,
    name: string,
    owner: string,
    page: number,
    tags: string[]
  ): Promise<TopicEntity[]> {
    // @TODO - type
    const query = this.getLatestVersionsQuery(owner, name, tags);

    query.skip(limit * (page === 1 ? 0 : page - 1)).take(limit);

    const result = await query.execute();

    return result.map((rawEntity) => {
      delete rawEntity['castedVersion'];

      return {
        name: rawEntity.name,
        schemaType: rawEntity.schemaType,
        tags: JSON.parse(rawEntity.tags),
        owner: rawEntity.owner,
        schema: JSON.parse(rawEntity.schema),
        id: rawEntity.id,
        version: rawEntity.version,
      };
    });
  }

  protected getLatestVersionsQuery(
    owner: string,
    name: string,
    tags: string[]
  ): SelectQueryBuilder<TopicEntity> {
    const qb = this.createQueryBuilder('t');

    qb.select('t.*');
    qb.distinctOn(['id']);
    if (owner) {
      qb.where('owner = :owner', { owner });
    }

    if (name) {
      qb.andWhere('name = :name', { name });
    }

    if (tags && tags.length) {
      // Tag values are passed as query parameters, never written into the SQL.
      const tagConditions: string[] = [];
      const tagParameters: Record<string, string> = {};

      tags.forEach((tag, index) => {
        tagConditions.push(`'"' || tags || '"' ILIKE :tag${index}`);
        tagParameters[`tag${index}`] = `%${tag}%`;
      });

      qb.andWhere(`(${tagConditions.join(' OR ')})`, tagParameters);
    }
    qb.orderBy('id,version', 'DESC');
    return qb;
  }
}
