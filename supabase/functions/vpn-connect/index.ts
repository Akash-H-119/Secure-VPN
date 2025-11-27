import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { username } = await req.json();

    console.log("VPN connection request from:", username);

    // In a real implementation, this would:
    // 1. Generate a WireGuard key pair for the user
    // 2. Register the user with your AWS WireGuard server
    // 3. Configure the tunnel on the server side
    // 4. Return the configuration including keys

    // For now, return mock data
    // You would replace this with actual WireGuard integration
    const mockUserPublicKey = `mock_user_key_${Date.now()}`;
    const mockServerPublicKey = `mock_server_key_${Date.now()}`;

    const config = {
      userPublicKey: mockUserPublicKey,
      serverPublicKey: mockServerPublicKey,
      serverEndpoint: "YOUR_AWS_SERVER_IP:51820",
      allowedIPs: "10.0.0.0/24",
      persistentKeepalive: 25,
    };

    console.log("Generated VPN config for:", username);

    return new Response(JSON.stringify(config), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    console.error("Error in vpn-connect:", error);
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    return new Response(JSON.stringify({ error: errorMessage }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});