import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { Network, Upload, Search, ArrowLeft, Check, X, Loader2, FileText, Image, FileIcon } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";

interface ActiveUser {
  user_id: string;
  profiles: {
    username: string;
  };
}

interface FileTransfer {
  id: string;
  sender_id: string;
  file_name: string;
  file_size: number;
  file_type: string;
  file_path: string | null;
  status: string;
  created_at: string;
  profiles: {
    username: string;
  };
}

export default function FileShare() {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [activeUsers, setActiveUsers] = useState<ActiveUser[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedUser, setSelectedUser] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [pendingRequests, setPendingRequests] = useState<FileTransfer[]>([]);

  useEffect(() => {
    if (!user) {
      navigate("/auth");
      return;
    }

    loadActiveUsers();
    loadPendingRequests();

    // Subscribe to real-time updates
    const channel = supabase
      .channel("file-transfers")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "file_transfers",
          filter: `recipient_id=eq.${user.id}`,
        },
        () => {
          loadPendingRequests();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, navigate]);

  const loadActiveUsers = async () => {
    const { data, error } = await supabase
      .from("active_users")
      .select(`
        user_id,
        profiles (
          username
        )
      `)
      .eq("is_connected", true)
      .neq("user_id", user?.id);

    if (!error && data) {
      setActiveUsers(data as any);
    }
  };

  const loadPendingRequests = async () => {
    if (!user) return;

    const { data, error } = await supabase
      .from("file_transfers")
      .select(`
        *,
        profiles!file_transfers_sender_id_fkey (
          username
        )
      `)
      .eq("recipient_id", user.id)
      .eq("status", "pending")
      .order("created_at", { ascending: false });

    if (!error && data) {
      setPendingRequests(data as any);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setSelectedFile(e.target.files[0]);
    }
  };

  const handleSendFile = async () => {
    if (!selectedFile || !selectedUser || !user) {
      toast({
        title: "Error",
        description: "Please select a file and recipient",
        variant: "destructive",
      });
      return;
    }

    setUploading(true);

    try {
      // Upload file to storage
      const fileExt = selectedFile.name.split(".").pop();
      const fileName = `${user.id}/${Date.now()}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from("file-transfers")
        .upload(fileName, selectedFile);

      if (uploadError) throw uploadError;

      // Create transfer request
      const { error: transferError } = await supabase.from("file_transfers").insert({
        sender_id: user.id,
        recipient_id: selectedUser,
        file_name: selectedFile.name,
        file_size: selectedFile.size,
        file_type: selectedFile.type,
        file_path: fileName,
        status: "pending",
      });

      if (transferError) throw transferError;

      toast({
        title: "File sent!",
        description: "Waiting for recipient confirmation...",
      });

      setSelectedFile(null);
      setSelectedUser(null);
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to send file",
        variant: "destructive",
      });
    } finally {
      setUploading(false);
    }
  };

  const handleAcceptTransfer = async (transferId: string, filePath: string) => {
    try {
      // Update transfer status
      const { error: updateError } = await supabase
        .from("file_transfers")
        .update({
          status: "accepted",
          accepted_at: new Date().toISOString(),
        })
        .eq("id", transferId);

      if (updateError) throw updateError;

      // Download file
      const { data, error: downloadError } = await supabase.storage
        .from("file-transfers")
        .download(filePath);

      if (downloadError) throw downloadError;

      // Create download link
      const url = URL.createObjectURL(data);
      const a = document.createElement("a");
      a.href = url;
      a.download = pendingRequests.find((r) => r.id === transferId)?.file_name || "file";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      // Mark as completed
      await supabase
        .from("file_transfers")
        .update({
          status: "completed",
          completed_at: new Date().toISOString(),
        })
        .eq("id", transferId);

      toast({
        title: "File received!",
        description: "File downloaded successfully.",
      });

      loadPendingRequests();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to receive file",
        variant: "destructive",
      });
    }
  };

  const handleRejectTransfer = async (transferId: string) => {
    try {
      await supabase
        .from("file_transfers")
        .update({ status: "rejected" })
        .eq("id", transferId);

      toast({
        title: "Request rejected",
        description: "File transfer declined.",
      });

      loadPendingRequests();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const getFileIcon = (fileType: string) => {
    if (fileType.startsWith("image/")) return <Image className="w-4 h-4" />;
    if (fileType.includes("pdf") || fileType.includes("document")) return <FileText className="w-4 h-4" />;
    return <FileIcon className="w-4 h-4" />;
  };

  const filteredUsers = activeUsers.filter((u) =>
    u.profiles.username.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-muted">
      <div className="container mx-auto p-6 max-w-6xl">
        <div className="flex items-center gap-4 mb-8">
          <Button variant="outline" size="icon" onClick={() => navigate("/")}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-primary to-accent flex items-center justify-center" style={{ boxShadow: "var(--shadow-glow)" }}>
              <Network className="w-6 h-6 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">Secure File Sharing</h1>
              <p className="text-sm text-muted-foreground">Transfer files through encrypted VPN tunnel</p>
            </div>
          </div>
        </div>

        {pendingRequests.length > 0 && (
          <Card className="mb-6 border-accent/50" style={{ boxShadow: "var(--shadow-card)" }}>
            <CardHeader>
              <CardTitle className="text-accent">Pending Requests</CardTitle>
              <CardDescription>Files waiting for your confirmation</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {pendingRequests.map((request) => (
                <div
                  key={request.id}
                  className="flex items-center justify-between p-4 rounded-lg bg-muted/50 border border-border/50"
                >
                  <div className="flex items-center gap-3">
                    {getFileIcon(request.file_type)}
                    <div>
                      <p className="font-medium">{request.file_name}</p>
                      <p className="text-sm text-muted-foreground">
                        From: {request.profiles.username} • {(request.file_size / 1024).toFixed(2)} KB
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={() => handleAcceptTransfer(request.id, request.file_path!)}
                    >
                      <Check className="w-4 h-4 mr-1" />
                      Accept
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => handleRejectTransfer(request.id)}
                    >
                      <X className="w-4 h-4 mr-1" />
                      Reject
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        <div className="grid gap-6 md:grid-cols-2">
          <Card className="border-border/50" style={{ boxShadow: "var(--shadow-card)" }}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Upload className="w-5 h-5" />
                Send File
              </CardTitle>
              <CardDescription>Select a file and recipient</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-2">Choose File</label>
                <Input
                  type="file"
                  onChange={handleFileSelect}
                  accept=".txt,.pdf,.docx,.doc,.jpg,.jpeg,.png,.gif"
                />
                {selectedFile && (
                  <p className="text-sm text-muted-foreground mt-2">
                    Selected: {selectedFile.name} ({(selectedFile.size / 1024).toFixed(2)} KB)
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Select Recipient</label>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {filteredUsers.map((u) => (
                    <button
                      key={u.user_id}
                      onClick={() => setSelectedUser(u.user_id)}
                      className={`w-full p-3 rounded-lg border transition-colors text-left ${
                        selectedUser === u.user_id
                          ? "border-primary bg-primary/10"
                          : "border-border hover:bg-muted/50"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <Avatar className="w-8 h-8">
                          <AvatarFallback className="bg-primary text-primary-foreground text-xs">
                            {u.profiles.username.slice(0, 2).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <span className="font-medium">{u.profiles.username}</span>
                      </div>
                    </button>
                  ))}
                  {filteredUsers.length === 0 && (
                    <p className="text-sm text-muted-foreground text-center py-4">
                      No active users found
                    </p>
                  )}
                </div>
              </div>

              <Button
                onClick={handleSendFile}
                disabled={!selectedFile || !selectedUser || uploading}
                className="w-full"
                size="lg"
              >
                {uploading ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Sending...
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4 mr-2" />
                    Send File
                  </>
                )}
              </Button>
            </CardContent>
          </Card>

          <Card className="border-border/50" style={{ boxShadow: "var(--shadow-card)" }}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Search className="w-5 h-5" />
                Active Users
              </CardTitle>
              <CardDescription>Users connected to the VPN</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Input
                placeholder="Search users..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />

              <div className="space-y-2 max-h-96 overflow-y-auto">
                {filteredUsers.map((u) => (
                  <div
                    key={u.user_id}
                    className="flex items-center gap-3 p-3 rounded-lg bg-muted/50 border border-border/50"
                  >
                    <div className="w-2 h-2 rounded-full bg-success" />
                    <Avatar className="w-10 h-10">
                      <AvatarFallback className="bg-primary text-primary-foreground">
                        {u.profiles.username.slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <p className="font-medium">{u.profiles.username}</p>
                      <p className="text-xs text-muted-foreground">Online</p>
                    </div>
                  </div>
                ))}
                {filteredUsers.length === 0 && (
                  <p className="text-sm text-muted-foreground text-center py-8">
                    {searchQuery ? "No users match your search" : "No active users at the moment"}
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}