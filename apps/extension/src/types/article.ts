export type SaveArticleInput = {
  title: string;
  url: string;
  content: string;
};

export type ReaderableResponse = { ok: true; readerable: boolean };

export type ArticleContentResponse =
  | { ok: true; url: string; title: string; content: string }
  | { ok: false; url: string };
