export interface LocalTaskSummary {
  id: string; // e.g. "076"
  slug: string; // e.g. "076-service-catalog-http-service"
  title: string;
  status: 'active' | 'backlog';
  filePath: string;
  description?: string;
  successCriteria?: string;
}
