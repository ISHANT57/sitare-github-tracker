import { useState, useRef, useEffect, useCallback } from "react";
import { useListStudents, useCreateStudent, useSyncStudent, useSyncAllStudents, getListStudentsQueryKey, useListBatches } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { Search, Plus, RefreshCw, Github, ExternalLink, X, Users } from "lucide-react";
import { Link } from "wouter";
import { formatDistanceToNow, parseISO } from "date-fns";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";

import { EmptyState, Eyebrow } from "@/components/PageHeader";
const studentSchema = z.object({
  name: z.string().min(2, "Name is required"),
  username: z.string().min(1, "GitHub username is required"),
  batch: z.string().min(1, "Batch is required"),
});

/* ── Autocomplete search ─────────────────────────────────────────────────── */
interface Student {
  id: number;
  name: string;
  username: string;
  avatarUrl: string | null;
  batch: string;
  score: number;
  totalCommits: number;
}

function StudentSearch({ students }: { students: Student[] | undefined }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(-1);
  const [, navigate] = useLocation();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const matches = query.trim().length === 0
    ? []
    : (students ?? [])
        .filter(
          (s) =>
            s.name.toLowerCase().includes(query.toLowerCase()) ||
            s.username.toLowerCase().includes(query.toLowerCase())
        )
        .slice(0, 8);

  const pick = useCallback(
    (username: string) => {
      setQuery("");
      setOpen(false);
      setCursor(-1);
      navigate(`/students/${username}`);
    },
    [navigate]
  );

  const handleKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setCursor((c) => Math.min(c + 1, matches.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setCursor((c) => Math.max(c - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (cursor >= 0 && matches[cursor]) pick(matches[cursor].username);
    } else if (e.key === "Escape") {
      setOpen(false);
      setCursor(-1);
    }
  };

  useEffect(() => {
    if (cursor >= 0 && listRef.current) {
      const item = listRef.current.children[cursor] as HTMLElement;
      item?.scrollIntoView({ block: "nearest" });
    }
  }, [cursor]);

  useEffect(() => {
    setOpen(query.trim().length > 0);
    setCursor(-1);
  }, [query]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (inputRef.current && !inputRef.current.closest("[data-autocomplete]")?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  return (
    <div className="relative flex-1" data-autocomplete="">
      <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none z-10" />
      <Input
        ref={inputRef}
        placeholder="Search by name or username…"
        className="pl-9 pr-8"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={handleKey}
        onFocus={() => query.trim() && setOpen(true)}
        autoComplete="off"
      />
      {query && (
        <button
          className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
          onClick={() => { setQuery(""); inputRef.current?.focus(); }}
          tabIndex={-1}
          aria-label="Clear"
        >
          <X className="h-4 w-4" />
        </button>
      )}

      {open && (
        <div className="absolute z-50 mt-1 w-full rounded-md border border-border bg-card shadow-lg overflow-hidden">
          {matches.length === 0 ? (
            <div className="px-4 py-3 text-sm text-muted-foreground">No students match &quot;{query}&quot;</div>
          ) : (
            <ul ref={listRef} className="max-h-72 overflow-y-auto py-1">
              {matches.map((s, i) => (
                <li
                  key={s.id}
                  className={cn(
                    "flex items-center gap-3 px-3 py-2.5 cursor-pointer select-none transition-colors",
                    cursor === i ? "bg-primary/10 text-foreground" : "hover:bg-muted/60"
                  )}
                  onMouseEnter={() => setCursor(i)}
                  onMouseDown={(e) => { e.preventDefault(); pick(s.username); }}
                >
                  <Avatar className="h-8 w-8 shrink-0 border border-border">
                    <AvatarImage src={s.avatarUrl || undefined} />
                    <AvatarFallback>{s.name.substring(0, 2).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm leading-tight truncate">
                      {highlightMatch(s.name, query)}
                    </div>
                    <div className="text-xs text-muted-foreground font-mono truncate">
                      @{highlightMatch(s.username, query)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-mono font-bold text-primary">{s.score}</div>
                    <div className="text-[10px] text-muted-foreground">{s.batch}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="border-t border-border px-3 py-1.5 flex items-center justify-between text-[10px] text-muted-foreground bg-muted/30">
            <span>↑↓ navigate</span>
            <span>↵ open profile</span>
            <span>esc close</span>
          </div>
        </div>
      )}
    </div>
  );
}

function highlightMatch(text: string, query: string): React.ReactNode {
  if (!query.trim()) return text;
  const idx = text.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-primary/30 text-foreground rounded-sm px-0.5">
        {text.slice(idx, idx + query.length)}
      </mark>
      {text.slice(idx + query.length)}
    </>
  );
}

/* ── Main page ───────────────────────────────────────────────────────────── */
export default function Students() {
  const { isAdmin } = useAuth();
  const [tableSearch, setTableSearch] = useState("");
  const [batchFilter, setBatchFilter] = useState("all");
  const [isAddOpen, setIsAddOpen] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [, navigate] = useLocation();

  const { data: students, isLoading } = useListStudents({
    batch: batchFilter === "all" ? undefined : batchFilter,
  });

  // The top-of-page autocomplete should search ALL students, independent of the
  // batch filter applied to the table below.
  const { data: allStudents } = useListStudents({});
  const { data: batches } = useListBatches();

  const createStudent = useCreateStudent({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListStudentsQueryKey() });
        setIsAddOpen(false);
        toast({ title: "Student added successfully" });
      },
      onError: (err) => {
        toast({ title: "Error adding student", description: err.message, variant: "destructive" });
      },
    },
  });

  const syncStudent = useSyncStudent();
  const syncAll = useSyncAllStudents({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListStudentsQueryKey() });
        toast({ title: "Sync initiated for all students" });
      },
    },
  });

  const form = useForm<z.infer<typeof studentSchema>>({
    resolver: zodResolver(studentSchema),
    defaultValues: { name: "", username: "", batch: "" },
  });

  const onSubmit = (data: z.infer<typeof studentSchema>) => createStudent.mutate({ data });

  const handleSync = (username: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    syncStudent.mutate(
      { username },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListStudentsQueryKey() });
          toast({ title: "Sync completed", description: `Synced data for ${username}` });
        },
      }
    );
  };

  const filteredStudents = students?.filter(
    (s) =>
      s.name.toLowerCase().includes(tableSearch.toLowerCase()) ||
      s.username.toLowerCase().includes(tableSearch.toLowerCase())
  );

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <Eyebrow>Roster</Eyebrow>
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Students</h1>
          <p className="text-muted-foreground">Manage and track individual student progress.</p>
        </div>
        {isAdmin && (
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => syncAll.mutate()} disabled={syncAll.isPending}>
            <RefreshCw className={`mr-2 h-4 w-4 ${syncAll.isPending ? "animate-spin" : ""}`} />
            Sync All
          </Button>
          <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" /> Add Student
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Add New Student</DialogTitle>
                <DialogDescription>Add a student to track their GitHub activity.</DialogDescription>
              </DialogHeader>
              <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                  <FormField control={form.control} name="name" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Full Name</FormLabel>
                      <FormControl><Input placeholder="Jane Doe" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="username" render={({ field }) => (
                    <FormItem>
                      <FormLabel>GitHub Username</FormLabel>
                      <FormControl><Input placeholder="janedoe" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="batch" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Batch</FormLabel>
                      <FormControl><Input placeholder="W24" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <div className="flex justify-end pt-4">
                    <Button type="submit" disabled={createStudent.isPending}>
                      {createStudent.isPending ? "Adding..." : "Add Student"}
                    </Button>
                  </div>
                </form>
              </Form>
            </DialogContent>
          </Dialog>
        </div>
        )}
      </div>

      {/* ── Autocomplete search bar ── */}
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
        <StudentSearch students={(allStudents ?? students) as Student[]} />
        <p className="text-xs text-muted-foreground whitespace-nowrap sm:mt-0">
          or filter the table below
        </p>
      </div>

      <Card>
        <div className="p-4 flex flex-col sm:flex-row gap-4 border-b border-border">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Filter table…"
              className="pl-9"
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
            />
          </div>
          <Select value={batchFilter} onValueChange={setBatchFilter}>
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="All Batches" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Batches</SelectItem>
              {batches?.map((b) => (
                <SelectItem key={b.batch} value={b.batch}>{b.batch}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead>Student</TableHead>
                <TableHead>Batch</TableHead>
                <TableHead className="text-right">Commits</TableHead>
                <TableHead className="text-right">Score</TableHead>
                <TableHead className="hidden md:table-cell">Last Sync</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell><div className="flex items-center space-x-3"><Skeleton className="h-8 w-8 rounded-full" /><Skeleton className="h-4 w-32" /></div></TableCell>
                    <TableCell><Skeleton className="h-4 w-12" /></TableCell>
                    <TableCell className="text-right"><Skeleton className="h-4 w-8 ml-auto" /></TableCell>
                    <TableCell className="text-right"><Skeleton className="h-4 w-10 ml-auto" /></TableCell>
                    <TableCell className="hidden md:table-cell"><Skeleton className="h-4 w-24" /></TableCell>
                    <TableCell className="text-right"><Skeleton className="h-8 w-8 ml-auto" /></TableCell>
                  </TableRow>
                ))
              ) : filteredStudents?.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6}>
                    <EmptyState icon={Users} title="No students found" description="Try another name, or clear the batch filter." />
                  </TableCell>
                </TableRow>
              ) : (
                filteredStudents?.map((student) => (
                  <TableRow
                    key={student.id}
                    className="group hover:bg-muted/30 cursor-pointer"
                    onClick={() => navigate(`/students/${student.username}`)}
                  >
                    <TableCell>
                      <div className="flex items-center space-x-3">
                        <Avatar className="h-8 w-8 border border-border">
                          <AvatarImage src={student.avatarUrl || undefined} />
                          <AvatarFallback>{student.name.substring(0, 2).toUpperCase()}</AvatarFallback>
                        </Avatar>
                        <div>
                          <div className="font-medium text-sm">{student.name}</div>
                          <div className="text-xs text-muted-foreground flex items-center">
                            <a
                              href={`https://github.com/${student.username}`}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="flex items-center hover:text-foreground hover:underline transition-colors"
                            >
                              <Github className="mr-1 h-3 w-3" /> {student.username} <ExternalLink className="ml-0.5 h-2.5 w-2.5" />
                            </a>
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="bg-secondary px-2 py-1 rounded text-xs">{student.batch}</span>
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm">{student.totalCommits}</TableCell>
                    <TableCell className="text-right font-mono text-sm font-bold text-primary">{student.score}</TableCell>
                    <TableCell className="hidden md:table-cell text-xs text-muted-foreground">
                      {student.lastSyncAt ? formatDistanceToNow(parseISO(student.lastSyncAt), { addSuffix: true }) : "Never"}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={(e) => handleSync(student.username, e)}
                        disabled={syncStudent.isPending && syncStudent.variables?.username === student.username}
                      >
                        <RefreshCw
                          className={`h-4 w-4 text-muted-foreground ${
                            syncStudent.isPending && syncStudent.variables?.username === student.username ? "animate-spin" : ""
                          }`}
                        />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
