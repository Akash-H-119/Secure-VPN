import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { Network, Power, Send, LogOut, Loader2 } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function Dashboard() {
  const { user, signOut } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [connecting, setConnecting] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState("disconnected");

  useEffect(() => {
    if (!user) {
      navigate("/auth");
      return;
    }

    checkConnectionStatus();
  }, [user, navigate]);

  const checkConnectionStatus = async () => {
    if (!user) return;

    const { data, error } = await supabase
      .from("vpn_connections")
      .select("*")
      .eq("user_id", user.id)
      .eq("status", "connected")
      .maybeSingle();

    if (!error && data) {
      setIsConnected(true);
      setConnectionStatus("connected");
    }
  };

  const handleConnect = async () => {
    if (!user) return;

    setConnecting(true);

    try {
      // Get user profile for username
      const { data: profile } = await supabase
        .from("profiles")
        .select("username")
        .eq("id", user.id)
        .single();

      if (!profile) {
        throw new Error("Profile not found");
      }

      // Call edge function to register with AWS server
      // This would communicate with your WireGuard server
      const { data: connectionData, error: functionError } = await supabase.functions.invoke(
        "vpn-connect",
        {
          body: { username: profile.username },
        }
      );

      if (functionError) throw functionError;

      // Store connection details
      const { error: dbError } = await supabase.from("vpn_connections").insert({
        user_id: user.id,
        status: "connected",
        public_key: connectionData.userPublicKey,
        server_public_key: connectionData.serverPublicKey,
        config_json: connectionData,
        connected_at: new Date().toISOString(),
      });

      if (dbError) throw dbError;

      // Update active users
      await supabase.from("active_users").upsert({
        user_id: user.id,
        is_connected: true,
        last_seen: new Date().toISOString(),
      });

      setIsConnected(true);
      setConnectionStatus("connected");

      toast({
        title: "Connected!",
        description: "VPN tunnel established successfully.",
      });
    } catch (error: any) {
      console.error("Connection error:", error);
      toast({
        title: "Connection failed",
        description: error.message || "Failed to establish VPN connection",
        variant: "destructive",
      });
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    if (!user) return;

    try {
      await supabase
        .from("vpn_connections")
        .update({
          status: "disconnected",
          disconnected_at: new Date().toISOString(),
        })
        .eq("user_id", user.id)
        .eq("status", "connected");

      await supabase
        .from("active_users")
        .update({ is_connected: false })
        .eq("user_id", user.id);

      setIsConnected(false);
      setConnectionStatus("disconnected");

      toast({
        title: "Disconnected",
        description: "VPN tunnel closed.",
      });
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-muted">
      <div className="container mx-auto p-6 max-w-6xl">
        <div className="flex justify-between items-center mb-8">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-primary to-accent flex items-center justify-center" style={{ boxShadow: "var(--shadow-glow)" }}>
              <Network className="w-6 h-6 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">SecureVPN Connect</h1>
              <p className="text-sm text-muted-foreground">Welcome back, {user?.email}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Button variant="outline" onClick={signOut}>
              <LogOut className="w-4 h-4 mr-2" />
              Sign Out
            </Button>
          </div>
        </div>

        <div className="grid gap-6 md:grid-cols-2 mb-6">
          <Card className="border-border/50" style={{ boxShadow: "var(--shadow-card)" }}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Power className="w-5 h-5" />
                Connection Status
              </CardTitle>
              <CardDescription>Manage your VPN connection</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between p-4 rounded-lg bg-muted/50">
                <span className="font-medium">Status</span>
                <div className="flex items-center gap-2">
                  <div
                    className={`w-2 h-2 rounded-full ${
                      isConnected ? "bg-success" : "bg-destructive"
                    }`}
                  />
                  <span className="capitalize">{connectionStatus}</span>
                </div>
              </div>

              {!isConnected ? (
                <Button
                  onClick={handleConnect}
                  disabled={connecting}
                  className="w-full"
                  size="lg"
                >
                  {connecting ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Connecting...
                    </>
                  ) : (
                    <>
                      <Power className="w-4 h-4 mr-2" />
                      Connect to VPN
                    </>
                  )}
                </Button>
              ) : (
                <Button
                  onClick={handleDisconnect}
                  variant="destructive"
                  className="w-full"
                  size="lg"
                >
                  <Power className="w-4 h-4 mr-2" />
                  Disconnect
                </Button>
              )}
            </CardContent>
          </Card>

          <Card className="border-border/50" style={{ boxShadow: "var(--shadow-card)" }}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Send className="w-5 h-5" />
                File Sharing
              </CardTitle>
              <CardDescription>Share files securely through the VPN</CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                onClick={() => navigate("/share")}
                disabled={!isConnected}
                className="w-full"
                size="lg"
              >
                <Send className="w-4 h-4 mr-2" />
                Open File Sharing
              </Button>
              {!isConnected && (
                <p className="text-sm text-muted-foreground mt-3 text-center">
                  Connect to VPN to enable file sharing
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        <Card className="border-border/50" style={{ boxShadow: "var(--shadow-card)" }}>
          <CardHeader>
            <CardTitle>About SecureVPN</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p>
              SecureVPN Connect provides encrypted file sharing through WireGuard VPN tunnels.
              Connect to the VPN, discover active users, and securely transfer files with
              end-to-end encryption.
            </p>
            <ul className="list-disc list-inside space-y-1">
              <li>Military-grade encryption</li>
              <li>Real-time user presence</li>
              <li>Secure file transfers with confirmation</li>
              <li>Support for multiple file types</li>
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}