export type SaveArticleInput = {
  title: string;
  url: string;
  content: string;
};

export type ArticleContentResponse = {
  ok: true;
  url: string;
  content: string;
};
