import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Input } from './ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger } from './ui/select';
import { Search } from 'lucide-react';
import { Separator } from './ui/separator';
import { Spinner } from './ui/spinner';
import type { LocalTaskSummary } from '../types/localTasks';

interface LocalTaskSelectorProps {
  selectedTask: LocalTaskSummary | null;
  onTaskChange: (task: LocalTaskSummary | null) => void;
  isOpen?: boolean;
  className?: string;
  disabled?: boolean;
}

export const LocalTaskSelector: React.FC<LocalTaskSelectorProps> = ({
  selectedTask,
  onTaskChange,
  isOpen = false,
  className = '',
  disabled = false,
}) => {
  const [tasks, setTasks] = useState<LocalTaskSummary[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setTasks([]);
      setHasLoaded(false);
      setError(null);
      setIsLoading(false);
      setSearchTerm('');
      onTaskChange(null);
      setDropdownOpen(false);
    }
  }, [isOpen, onTaskChange]);

  const loadTasks = useCallback(async () => {
    const api = window.electronAPI;
    if (!api?.localTasksList) {
      setError('Local tasks integration not available.');
      setHasLoaded(true);
      return;
    }

    setIsLoading(true);
    try {
      const result = await api.localTasksList();
      if (!isMountedRef.current) return;
      if (!result?.success) throw new Error(result?.error || 'Failed to load tasks.');
      setTasks(result.tasks ?? []);
      setError(null);
    } catch (err) {
      if (!isMountedRef.current) return;
      setError(err instanceof Error ? err.message : 'Failed to load local tasks.');
      setTasks([]);
    } finally {
      if (!isMountedRef.current) return;
      setIsLoading(false);
      setHasLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!isOpen || isLoading || hasLoaded) return;
    loadTasks();
  }, [isOpen, isLoading, hasLoaded, loadTasks]);

  const displayTasks = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return tasks;
    return tasks.filter(
      (t) =>
        t.title.toLowerCase().includes(term) ||
        t.slug.toLowerCase().includes(term) ||
        t.id.includes(term)
    );
  }, [tasks, searchTerm]);

  const handleSelect = (value: string) => {
    if (value === '__clear__') {
      onTaskChange(null);
      return;
    }
    const task = displayTasks.find((t) => t.slug === value) ?? null;
    onTaskChange(task);
  };

  const isDisabled = disabled || isLoading;

  const placeholder = isLoading
    ? 'Loading…'
    : error
      ? 'Error loading tasks'
      : 'Select a local task';

  return (
    <div className={`min-w-0 max-w-full overflow-hidden ${className}`} style={{ maxWidth: '100%' }}>
      <Select
        value={selectedTask?.slug ?? '__clear__'}
        onValueChange={handleSelect}
        disabled={isDisabled}
        open={dropdownOpen}
        onOpenChange={(open) => setDropdownOpen(open)}
      >
        <SelectTrigger
          className="h-9 w-full overflow-hidden border-none bg-muted"
          style={{ maxWidth: '100%' }}
        >
          <div className="flex w-full items-center gap-2 overflow-hidden text-left text-foreground">
            {selectedTask ? (
              <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
                <span className="inline-flex items-center gap-1.5 rounded border border-border bg-muted px-1.5 py-0.5 dark:border-border dark:bg-card">
                  <span className="text-[11px] font-medium text-foreground">
                    #{selectedTask.id}
                  </span>
                </span>
                <span className="truncate text-muted-foreground">{selectedTask.title}</span>
                <span className="shrink-0 rounded-sm bg-muted px-1 py-0.5 text-[10px] text-muted-foreground">
                  {selectedTask.status}
                </span>
              </div>
            ) : (
              <>
                {isLoading ? (
                  <>
                    <span className="truncate text-muted-foreground">Loading tasks</span>
                    <Spinner size="sm" />
                  </>
                ) : (
                  <span className="truncate text-muted-foreground">{placeholder}</span>
                )}
              </>
            )}
          </div>
        </SelectTrigger>
        <SelectContent side="top" className="z-[120] w-full max-w-[480px]">
          <div className="relative px-3 py-2">
            <Search className="absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search by name or ID…"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              disabled={disabled}
              className="h-7 w-full border-none bg-transparent pl-9 pr-3 focus:outline-none focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0"
            />
          </div>
          <Separator />
          <div className="max-h-80 overflow-y-auto overflow-x-hidden py-1">
            <SelectItem value="__clear__">
              <span className="text-sm text-muted-foreground">None</span>
            </SelectItem>
            <Separator className="my-1" />
            {displayTasks.length > 0 ? (
              displayTasks.map((task) => (
                <SelectItem key={task.slug} value={task.slug}>
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded border border-border bg-muted px-1.5 py-0.5 dark:border-border dark:bg-card">
                      <span className="text-[11px] font-medium text-foreground">#{task.id}</span>
                    </span>
                    <span className="truncate text-muted-foreground">{task.title}</span>
                    <span className="shrink-0 rounded-sm bg-muted px-1 py-0.5 text-[10px] text-muted-foreground">
                      {task.status}
                    </span>
                  </span>
                </SelectItem>
              ))
            ) : hasLoaded && !isLoading ? (
              <div className="px-3 py-2 text-sm text-muted-foreground">
                {error ?? (searchTerm.trim() ? `No tasks matching "${searchTerm}"` : 'No tasks found')}
              </div>
            ) : null}
          </div>
        </SelectContent>
      </Select>
    </div>
  );
};

export default LocalTaskSelector;
