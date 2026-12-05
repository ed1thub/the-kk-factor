import {
  mockArticles,
  mockCategories,
} from "../data/mockArticles";

export async function getCategories() {
  return mockCategories;
}

export async function getArticles({
  category,
  page = 1,
  limit = 10,
} = {}) {
  const articles = mockArticles.filter(
    (article) =>
      !category || article.category.slug === category
  );

  const start = (page - 1) * limit;

  return {
    articles: articles.slice(start, start + limit),
    pagination: {
      page,
      limit,
      total: articles.length,
      totalPages: Math.ceil(articles.length / limit),
    },
  };
}

export async function getArticleById(id) {
  const article = mockArticles.find(
    (article) => article.id === id
  );

  if (!article) {
    throw new Error("HTTP 404");
  }

  return article;
}

export async function getBreakingArticles() {
  return mockArticles.filter(
    (article) => article.breaking
  );
}