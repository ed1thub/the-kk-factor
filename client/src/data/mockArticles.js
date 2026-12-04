import { categories } from "./categories";

export const mockCategories = categories.map((category, index) => ({
  id: (index + 1).toString(16).padStart(24, "0"),
  ...category,
}));

const stories = [
  {
    category: "technology",
    title: "The next chapter of artificial intelligence",
    summary: "Exploring how emerging technologies could reshape everyday life.",
    breaking: true,
  },
  {
    category: "sports",
    title: "A new generation of sporting talent",
    summary: "Exploring the future of competitive sport.",
  },
  {
    category: "business",
    title: "The changing landscape of global business",
    summary: "How businesses are adapting to new challenges.",
  },
  {
    category: "health",
    title: "Building healthier everyday habits",
    summary: "Exploring the importance of health and wellbeing.",
  },
  {
    category: "entertainment",
    title: "A new era of digital entertainment",
    summary: "How technology is changing creative industries.",
  },
  {
    category: "travel",
    title: "Discovering destinations beyond the ordinary",
    summary: "Exploring new perspectives on travel.",
  },
];

export const mockArticles = stories.map((story, index) => ({
  id: (index + 100).toString(16).padStart(24, "0"),
  title: story.title,
  summary: story.summary,
  content: `${story.summary}\n\nThis is demonstration content for The KK Factor development environment.`,
  imageUrl: null,
  category: mockCategories.find(
    (category) => category.slug === story.category
  ),
  author: "News Desk",
  publishedAt: new Date(
    Date.UTC(2026, 11, 2, 10 - index)
  ).toISOString(),
  breaking: story.breaking ?? false,
}));