import { ExternalLink, GitCommit, Globe, Star, Users } from "lucide-react";
import { languageColor, safeUrl, timeAgo, type Project } from "@/lib/projects";
import { cn } from "@/lib/utils";

/** One repository: name, what it is, its tech, recent activity and latest commit. */
export function ProjectItem({ project, compact = false, className }: { project: Project; compact?: boolean; className?: string }) {
  const owner = project.repoFullName.split("/")[0];
  const repoUrl = safeUrl(project.url) ?? `https://github.com/${project.repoFullName}`;
  const homepage = safeUrl(project.homepage);
  return (
    <div className={cn("min-w-0 rounded-xl border border-border bg-background/60 p-3", className)}>
      <div className="flex items-start justify-between gap-2">
        <a
          href={repoUrl}
          target="_blank"
          rel="noreferrer"
          className="group inline-flex min-w-0 items-center font-medium text-foreground hover:text-primary"
          title={project.repoFullName}
        >
          {!project.isOwner && <span className="max-w-[40%] shrink truncate text-muted-foreground">{owner}/</span>}
          <span className="min-w-0 truncate">{project.name}</span>
          <ExternalLink className="ml-1 h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-60" />
        </a>
        <div className="flex shrink-0 items-center gap-1">
          {!project.isOwner && (
            <span title="A repository owned by someone else (an org or a classmate)" className="inline-flex items-center gap-1 rounded-md bg-accent px-1.5 py-0.5 text-[10px] font-medium text-accent-foreground">
              <Users className="h-3 w-3" /> Collab
            </span>
          )}
          {project.isFork && <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">Fork</span>}
        </div>
      </div>

      <p className={cn("mt-1 text-xs leading-relaxed text-muted-foreground", compact ? "line-clamp-1" : "line-clamp-2")}>
        {project.description || <span className="italic opacity-70">No description</span>}
      </p>

      {!compact && project.topics.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {project.topics.slice(0, 4).map((t) => (
            <span key={t} className="rounded-full bg-accent/70 px-2 py-0.5 text-[10px] text-accent-foreground">{t}</span>
          ))}
        </div>
      )}

      {!compact && project.latestMessage && (
        <p className="mt-2 truncate rounded-md bg-muted/60 px-2 py-1 font-mono text-[11px] text-foreground/80" title={project.latestMessage}>
          <span className="text-muted-foreground">latest:</span> {project.latestMessage}
        </p>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
        {project.language && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: languageColor(project.language) }} />
            {project.language}
          </span>
        )}
        <span className="inline-flex items-center gap-1 font-mono">
          <GitCommit className="h-3 w-3" /> {project.commits30d}
        </span>
        {project.stars > 0 && (
          <span className="inline-flex items-center gap-1 font-mono">
            <Star className="h-3 w-3" /> {project.stars}
          </span>
        )}
        <span>{timeAgo(project.lastActivityAt)}</span>
        {homepage && (
          <a href={homepage} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
            <Globe className="h-3 w-3" /> Live
          </a>
        )}
      </div>
    </div>
  );
}
