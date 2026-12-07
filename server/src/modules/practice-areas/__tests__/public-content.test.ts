import {
  paginatedSchema,
  publicArticleSchema,
  publicArticleSummarySchema,
  publicLawyerSchema,
  publicLawyerSummarySchema,
  publicPracticeAreaSchema,
} from '@casebridge/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { seedContent } from '../../../scripts/seed-content.js';
import { useTestDatabase } from '../../../test/db.js';
import { createTestApp } from '../../../test/helpers.js';
import { ArticleModel } from '../../articles/model.js';
import { AvailabilityModel } from '../../availability/model.js';
import { excerptOf } from '../../articles/dto.js';
import { FaqModel } from '../../faqs/model.js';
import { LawyerProfileModel } from '../../lawyers/model.js';
import { UserModel } from '../../users/model.js';
import { PracticeAreaModel } from '../model.js';

useTestDatabase();

const app = createTestApp();
const get = (path: string) => request(app).get(`/api/v1/public${path}`);
const data = (response: { body: unknown }) => (response.body as { data: unknown }).data;

beforeEach(async () => {
  await seedContent();
});

describe('seedContent', () => {
  it('adds the sample content once, and nothing the second time', async () => {
    await PracticeAreaModel.deleteMany({});
    await LawyerProfileModel.deleteMany({});
    await ArticleModel.deleteMany({});
    await FaqModel.deleteMany({});

    expect(await seedContent()).toEqual({ areas: 3, lawyers: 4, articles: 3, faqs: 3 });
    expect(await seedContent()).toEqual({ areas: 0, lawyers: 0, articles: 0, faqs: 0 });
    expect(await AvailabilityModel.countDocuments()).toBe(4);
  });

  it('gives sample lawyers no password, so nobody can sign in as them', async () => {
    const users = await UserModel.find({ role: 'lawyer' }).lean();
    expect(users).toHaveLength(4);
    expect(users.every((user) => user.passwordHash === null)).toBe(true);
  });
});

describe('public practice areas', () => {
  it('lists active areas in order, without ids or internal fields', async () => {
    await PracticeAreaModel.updateOne({ slug: 'family' }, { isActive: false });

    const response = await get('/practice-areas').expect(200);

    const page = paginatedSchema(publicPracticeAreaSchema.strict()).parse(data(response));
    expect(page.items.map((area) => area.slug)).toEqual(['property', 'corporate']);
    expect(page.total).toBe(2);
  });

  it('shows one area, and 404 for a hidden or unknown one', async () => {
    await get('/practice-areas/family').expect(200);
    await PracticeAreaModel.updateOne({ slug: 'family' }, { isActive: false });
    await get('/practice-areas/family').expect(404);
    await get('/practice-areas/nothing').expect(404);
    await get('/practice-areas/Not%20A%20Slug').expect(400);
  });
});

describe('public lawyers', () => {
  const list = async (query = '') =>
    paginatedSchema(publicLawyerSummarySchema.strict()).parse(
      data(await get(`/lawyers${query}`).expect(200)),
    );

  it('lists published lawyers by name with nothing private', async () => {
    const response = await get('/lawyers').expect(200);

    expect((await list()).items.map((l) => l.name)).toEqual([
      'Ayesha Sample',
      'Bilal Demo',
      'Hina Example',
      'Usman Placeholder',
    ]);
    expect(response.text).not.toMatch(/@example\.test|passwordHash|userId|phone/);
  });

  it('filters by practice area and by city, ignoring capitals', async () => {
    expect((await list('?area=property')).items.map((l) => l.slug)).toEqual([
      'bilal-demo',
      'usman-placeholder',
    ]);
    expect((await list('?city=islamabad')).items.map((l) => l.slug)).toEqual(['hina-example']);
    expect((await list('?area=property&city=Islamabad')).total).toBe(0);
    expect((await list('?area=unknown-area')).total).toBe(0);
    expect((await list('?area=&city=')).total).toBe(4);
  });

  it('treats characters in the city filter literally', async () => {
    expect((await list('?city=.*')).total).toBe(0);
  });

  it('pages the results', async () => {
    const page = await list('?limit=2&page=2');
    expect(page).toMatchObject({ page: 2, limit: 2, total: 4 });
    expect(page.items.map((l) => l.slug)).toEqual(['hina-example', 'usman-placeholder']);
  });

  it('hides unpublished profiles and deactivated lawyers', async () => {
    await LawyerProfileModel.updateOne({ slug: 'bilal-demo' }, { isPublished: false });
    await UserModel.updateOne({ email: 'sample.hina@example.test' }, { isActive: false });

    expect((await list()).total).toBe(2);
    await get('/lawyers/bilal-demo').expect(404);
    await get('/lawyers/hina-example').expect(404);
    const cities = data(await get('/lawyer-cities').expect(200));
    expect(cities).toEqual({ cities: ['Lahore'] });
  });

  it('shows a full profile', async () => {
    const response = await get('/lawyers/ayesha-sample').expect(200);

    const lawyer = publicLawyerSchema
      .strict()
      .parse((data(response) as { lawyer: unknown }).lawyer);
    expect(lawyer).toMatchObject({
      name: 'Ayesha Sample',
      courts: ['Family Courts, Lahore', 'Lahore High Court'],
      practiceAreas: [{ slug: 'family' }],
    });
  });
});

describe('public articles', () => {
  it('lists only published articles, newest first, without bodies', async () => {
    await ArticleModel.create({
      title: 'Unfinished',
      slug: 'unfinished',
      body: 'Draft text that nobody should see yet.',
    });

    const response = await get('/articles').expect(200);

    const page = paginatedSchema(publicArticleSummarySchema.strict()).parse(data(response));
    expect(page.items.map((a) => a.slug)).toEqual([
      'what-is-a-wakalatnama',
      'stages-of-a-civil-case',
      'what-to-bring-to-a-consultation',
    ]);
    expect(response.text).not.toContain('nobody should see');
    await get('/articles/unfinished').expect(404);
  });

  it('shows one article with its text', async () => {
    const response = await get('/articles/stages-of-a-civil-case').expect(200);
    const article = publicArticleSchema.parse((data(response) as { article: unknown }).article);
    expect(article.body).toContain('## Judgment');
  });
});

describe('excerptOf', () => {
  it('skips headings and cuts long text at a word', () => {
    expect(excerptOf('## Heading\n\nFirst paragraph.')).toBe('First paragraph.');
    const long = excerptOf(`${'word '.repeat(60)}`);
    expect(long.length).toBeLessThanOrEqual(161);
    expect(long.endsWith('word…')).toBe(true);
  });
});
