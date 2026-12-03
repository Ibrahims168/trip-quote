import type { MetadataRoute } from "next";
import { appUrl } from "@/lib/utils";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: appUrl("/"), lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: appUrl("/signup"), lastModified: now, priority: 0.8 },
    { url: appUrl("/login"), lastModified: now, priority: 0.5 },
    { url: appUrl("/integrations"), lastModified: now, changeFrequency: "weekly", priority: 0.7 },
    { url: appUrl("/help"), lastModified: now, changeFrequency: "weekly", priority: 0.7 },
    { url: appUrl("/changelog"), lastModified: now, changeFrequency: "weekly", priority: 0.5 },
    { url: appUrl("/about"), lastModified: now, priority: 0.4 },
    { url: appUrl("/contact"), lastModified: now, priority: 0.4 },
    { url: appUrl("/status"), lastModified: now, changeFrequency: "daily", priority: 0.3 },
    { url: appUrl("/privacy"), lastModified: now, priority: 0.3 },
    { url: appUrl("/terms"), lastModified: now, priority: 0.3 },
  ];
}
