import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { ArrowLeft, Mail, Trash2, Check } from "lucide-react";

type Message = {
  id: string;
  name: string;
  email: string;
  subject: string | null;
  message: string;
  is_read: boolean;
  created_at: string;
};

function MessagesPage() {
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  const load = async () => {
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) {
      setIsAdmin(false);
      return;
    }
    const { data: roleData } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userData.user.id)
      .eq("role", "admin")
      .maybeSingle();
    const admin = !!roleData;
    setIsAdmin(admin);
    if (!admin) return;
    const { data, error } = await supabase
      .from("contact_messages")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      toast.error(error.message);
      return;
    }
    setMessages(data as Message[]);
  };

  useEffect(() => {
    load();
  }, []);

  const toggleRead = async (m: Message) => {
    const { error } = await supabase
      .from("contact_messages")
      .update({ is_read: !m.is_read })
      .eq("id", m.id);
    if (error) return toast.error(error.message);
    setMessages((cur) => cur?.map((x) => (x.id === m.id ? { ...x, is_read: !m.is_read } : x)) ?? null);
  };

  const remove = async (m: Message) => {
    if (!confirm("Delete this message?")) return;
    const { error } = await supabase.from("contact_messages").delete().eq("id", m.id);
    if (error) return toast.error(error.message);
    setMessages((cur) => cur?.filter((x) => x.id !== m.id) ?? null);
  };

  if (isAdmin === null) return <div className="p-8">Loading…</div>;
  if (!isAdmin)
    return (
      <div className="p-8 max-w-xl mx-auto">
        <p className="text-muted-foreground mb-4">You don't have permission to view this page.</p>
        <Button asChild variant="outline"><Link to="/">Back home</Link></Button>
      </div>
    );

  const unread = messages?.filter((m) => !m.is_read).length ?? 0;

  return (
    <div className="max-w-4xl mx-auto p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <Button asChild variant="ghost" size="sm" className="mb-2">
            <Link to="/"><ArrowLeft className="size-4" /> Back</Link>
          </Button>
          <h1 className="text-2xl font-semibold">Contact Inbox</h1>
          <p className="text-sm text-muted-foreground">{messages?.length ?? 0} total · {unread} unread</p>
        </div>
      </div>
      <div className="grid gap-3">
        {messages?.length === 0 && <p className="text-muted-foreground">No messages yet.</p>}
        {messages?.map((m) => (
          <Card key={m.id} className={m.is_read ? "opacity-70" : ""}>
            <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  {m.subject || "(no subject)"}
                  {!m.is_read && <Badge>New</Badge>}
                </CardTitle>
                <div className="text-sm text-muted-foreground mt-1">
                  From <span className="font-medium text-foreground">{m.name}</span> &lt;{m.email}&gt; · {new Date(m.created_at).toLocaleString()}
                </div>
              </div>
              <div className="flex gap-1">
                <Button size="sm" variant="outline" asChild>
                  <a href={`mailto:${m.email}?subject=Re: ${encodeURIComponent(m.subject || "Your message")}`}>
                    <Mail className="size-4" /> Reply
                  </a>
                </Button>
                <Button size="sm" variant="ghost" onClick={() => toggleRead(m)} title={m.is_read ? "Mark unread" : "Mark read"}>
                  <Check className="size-4" />
                </Button>
                <Button size="sm" variant="ghost" onClick={() => remove(m)}>
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <p className="whitespace-pre-wrap text-sm">{m.message}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export const Route = createFileRoute("/_authenticated/messages")({
  head: () => ({
    meta: [
      { title: "Contact Inbox — SeisDepth" },
      { name: "description", content: "Review and reply to contact form submissions sent through SeisDepth." },
      { property: "og:title", content: "Contact Inbox — SeisDepth" },
      { property: "og:description", content: "Review and reply to contact form submissions sent through SeisDepth." },
      { property: "og:url", content: "/messages" },
    ],
    links: [{ rel: "canonical", href: "/messages" }],
  }),
  component: MessagesPage,
});
