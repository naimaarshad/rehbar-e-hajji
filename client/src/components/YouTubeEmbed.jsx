import { getYoutubeId } from "../utils/youtube";

export default function YouTubeEmbed({ url, title = "Guide video" }) {
  const id = getYoutubeId(url);
  if (!id) return null;

  return (
    <iframe
      className="w-full aspect-video rounded-xl border border-ink/10"
      src={`https://www.youtube.com/embed/${id}`}
      title={title}
      loading="lazy"
      allow="accelerometer; encrypted-media; picture-in-picture"
      allowFullScreen
    />
  );
}
