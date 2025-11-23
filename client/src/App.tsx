import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuth } from "@/hooks/useAuth";
import Sidebar from "@/components/Sidebar";
import Landing from "@/pages/Landing";
import Dashboard from "@/pages/Dashboard";
import Analytics from "@/pages/Analytics";
import Calendar from "@/pages/Calendar";
import Messages from "@/pages/MessagesNew";
import Comments from "@/pages/Comments";
import Upload from "@/pages/Upload";
import ConnectSocials from "@/pages/ConnectSocials";
import Settings from "@/pages/Settings";
import Subscription from "@/pages/Subscription";
import NotFound from "@/pages/not-found";

function Router() {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <div className="text-xl text-gray-600">Loading...</div>
      </div>
    );
  }

  return (
    <Switch>
      {/* Landing page is always shown at root */}
      <Route path="/" component={Landing} />
      
      {/* Protected app routes */}
      {isAuthenticated ? (
        <>
          <Route path="/dashboard">
            <div className="flex h-screen overflow-hidden">
              <Sidebar />
              <main className="flex-1 ml-64 overflow-hidden">
                <Dashboard />
              </main>
            </div>
          </Route>
          <Route path="/analytics">
            <div className="flex h-screen overflow-hidden">
              <Sidebar />
              <main className="flex-1 ml-64 overflow-hidden">
                <Analytics />
              </main>
            </div>
          </Route>
          <Route path="/calendar">
            <div className="flex h-screen overflow-hidden">
              <Sidebar />
              <main className="flex-1 ml-64 overflow-hidden">
                <Calendar />
              </main>
            </div>
          </Route>
          <Route path="/messages">
            <div className="flex h-screen overflow-hidden">
              <Sidebar />
              <main className="flex-1 ml-64 overflow-hidden">
                <Messages />
              </main>
            </div>
          </Route>
          <Route path="/comments">
            <div className="flex h-screen overflow-hidden">
              <Sidebar />
              <main className="flex-1 ml-64 overflow-hidden">
                <Comments />
              </main>
            </div>
          </Route>
          <Route path="/upload">
            <div className="flex h-screen overflow-hidden">
              <Sidebar />
              <main className="flex-1 ml-64 overflow-hidden">
                <Upload />
              </main>
            </div>
          </Route>
          <Route path="/connect">
            <div className="flex h-screen overflow-hidden">
              <Sidebar />
              <main className="flex-1 ml-64 overflow-hidden">
                <ConnectSocials />
              </main>
            </div>
          </Route>
          <Route path="/settings">
            <div className="flex h-screen overflow-hidden">
              <Sidebar />
              <main className="flex-1 ml-64 overflow-hidden">
                <Settings />
              </main>
            </div>
          </Route>
          <Route path="/subscription">
            <div className="flex h-screen overflow-hidden">
              <Sidebar />
              <main className="flex-1 ml-64 overflow-hidden">
                <Subscription />
              </main>
            </div>
          </Route>
        </>
      ) : (
        /* Redirect unauthenticated users to landing page for protected routes */
        <>
          <Route path="/dashboard" component={Landing} />
          <Route path="/analytics" component={Landing} />
          <Route path="/calendar" component={Landing} />
          <Route path="/messages" component={Landing} />
          <Route path="/comments" component={Landing} />
          <Route path="/upload" component={Landing} />
          <Route path="/connect" component={Landing} />
          <Route path="/settings" component={Landing} />
          <Route path="/subscription" component={Landing} />
        </>
      )}
      
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Router />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
