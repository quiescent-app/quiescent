export type SaveArticleInput = {
  title: string;
  url: string;
  content: string;
  contentFormat: "html";
};

export type ArticleContentResponse =
  | { ok: true; url: string; title: string; content: string }
  | { ok: false; url: string };
