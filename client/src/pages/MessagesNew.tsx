import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { 
  MessageSquare, 
  AlertCircle, 
  ExternalLink, 
  CreditCard,
  CheckCircle,
  Facebook,
  Instagram,
  Twitter
} from "lucide-react";

export default function MessagesPage() {
  const { data: messagesData, isLoading } = useQuery({
    queryKey: ["/api/messages"],
  });

  // Extract data from the API response
  const conversations = messagesData?.conversations || {};
  const apiErrors = messagesData?.errors || [];
  const messagingEnabled = messagesData?.messagingEnabled || false;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full mx-auto mb-4" />
          <p className="text-muted-foreground">Loading messages...</p>
        </div>
      </div>
    );
  }

  // Check if there are messaging setup errors
  const hasMessagingErrors = apiErrors.some((error: any) => 
    error.error?.includes('not linked') || 
    error.error?.includes('Business') ||
    error.error?.includes('messaging') ||
    error.error?.includes('156')
  );

  return (
    <div className="container mx-auto p-6 max-w-4xl">
      <div className="mb-6">
        <h1 className="text-3xl font-bold mb-2">Social Media Messages</h1>
        <p className="text-muted-foreground">
          Manage direct messages from Facebook, Instagram, and Twitter in one unified inbox
        </p>
      </div>

      {/* Current Status Card */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageSquare className="w-5 h-5" />
            Messaging Status
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4">
            <div className="flex items-center justify-between">
              <span>Facebook Messages</span>
              <Badge variant={apiErrors.find(e => e.platform === 'facebook') ? "destructive" : "secondary"}>
                {apiErrors.find(e => e.platform === 'facebook') ? "Not Available" : "Connected"}
              </Badge>
            </div>
            <div className="flex items-center justify-between">
              <span>Instagram Messages</span>
              <Badge variant={apiErrors.find(e => e.platform === 'instagram') ? "destructive" : "secondary"}>
                {apiErrors.find(e => e.platform === 'instagram') ? "Not Available" : "Connected"}
              </Badge>
            </div>
            <div className="flex items-center justify-between">
              <span>Twitter/X Messages</span>
              <Badge variant="secondary">Not Connected</Badge>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Setup Requirements */}
      {hasMessagingErrors && (
        <Alert className="mb-6">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Messaging Setup Required</AlertTitle>
          <AlertDescription>
            Social media messaging requires additional setup and subscription upgrades through Ayrshare.
          </AlertDescription>
        </Alert>
      )}

      {/* Setup Steps */}
      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CreditCard className="w-5 h-5" />
              1. Upgrade to Ayrshare Business Plan
            </CardTitle>
            <CardDescription>
              Messaging features are only available on Ayrshare Business Plans
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="bg-muted p-4 rounded-lg">
                <h4 className="font-medium mb-2">What you get with Business Plan:</h4>
                <ul className="text-sm space-y-1">
                  <li className="flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 text-green-500" />
                    Direct message management for Facebook, Instagram, Twitter
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 text-green-500" />
                    Unified inbox across all platforms
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 text-green-500" />
                    Advanced analytics and reporting
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 text-green-500" />
                    Team collaboration features
                  </li>
                </ul>
              </div>
              <Button 
                onClick={() => window.open('https://www.ayrshare.com/pricing', '_blank')}
                className="w-full sm:w-auto"
              >
                <ExternalLink className="w-4 h-4 mr-2" />
                View Ayrshare Pricing
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5" />
              2. Enable Messaging Add-on
            </CardTitle>
            <CardDescription>
              Additional $5/month per user profile for messaging capabilities
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                After upgrading to Business Plan, you'll need to enable the messaging add-on 
                in your Ayrshare dashboard for each social media profile you want to manage.
              </p>
              <Button 
                variant="outline"
                onClick={() => window.open('https://www.ayrshare.com/dashboard/messaging', '_blank')}
                className="w-full sm:w-auto"
              >
                <ExternalLink className="w-4 h-4 mr-2" />
                Enable Messaging in Dashboard
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>3. Platform-Specific Requirements</CardTitle>
            <CardDescription>
              Each platform has specific requirements for messaging
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4">
              <div className="border rounded-lg p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Facebook className="w-5 h-5 text-blue-600" />
                  <h4 className="font-medium">Facebook Messenger</h4>
                </div>
                <ul className="text-sm text-muted-foreground space-y-1">
                  <li>• Business Page required (not personal profile)</li>
                  <li>• Page must have messaging enabled</li>
                  <li>• Must accept messages from anyone</li>
                </ul>
              </div>

              <div className="border rounded-lg p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Instagram className="w-5 h-5 text-pink-600" />
                  <h4 className="font-medium">Instagram Direct</h4>
                </div>
                <ul className="text-sm text-muted-foreground space-y-1">
                  <li>• Professional account (Business or Creator)</li>
                  <li>• 7-day response window for customer service</li>
                  <li>• Connected to Facebook Business Manager</li>
                </ul>
              </div>

              <div className="border rounded-lg p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Twitter className="w-5 h-5 text-black" />
                  <h4 className="font-medium">Twitter/X Direct Messages</h4>
                </div>
                <ul className="text-sm text-muted-foreground space-y-1">
                  <li>• Standard Twitter account</li>
                  <li>• Direct messages enabled in settings</li>
                  <li>• Accept messages from anyone (optional)</li>
                </ul>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Error Details */}
        {apiErrors.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <AlertCircle className="w-5 h-5" />
                Current Connection Issues
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {apiErrors.map((error: any, index: number) => (
                  <Alert key={index} variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle className="capitalize">{error.platform}</AlertTitle>
                    <AlertDescription>
                      {error.error}
                    </AlertDescription>
                  </Alert>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Next Steps */}
        <Card className="bg-blue-50 border-blue-200">
          <CardHeader>
            <CardTitle>Next Steps</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="list-decimal list-inside space-y-2 text-sm">
              <li>Visit Ayrshare.com and upgrade to a Business Plan</li>
              <li>Enable messaging add-on in your Ayrshare dashboard</li>
              <li>Ensure your social media accounts meet platform requirements</li>
              <li>Reconnect your social accounts with messaging permissions</li>
              <li>Return here to start managing your messages</li>
            </ol>
            <div className="mt-4 flex gap-2">
              <Button 
                onClick={() => window.open('https://www.ayrshare.com/pricing', '_blank')}
              >
                <ExternalLink className="w-4 h-4 mr-2" />
                Get Started with Ayrshare
              </Button>
              <Button 
                variant="outline"
                onClick={() => window.open('https://www.ayrshare.com/docs/apis/messages/overview', '_blank')}
              >
                View Documentation
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}