import React, { useState, useEffect } from 'react';
import { Elements, PaymentElement, useStripe, useElements } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Check, Star, Zap, Building } from "lucide-react";

// Load Stripe
if (!import.meta.env.VITE_STRIPE_PUBLIC_KEY) {
  throw new Error('Missing required Stripe key: VITE_STRIPE_PUBLIC_KEY');
}
const stripePromise = loadStripe(import.meta.env.VITE_STRIPE_PUBLIC_KEY);

// Subscription tiers configuration
const SUBSCRIPTION_TIERS = {
  starter: {
    name: "Starter",
    price: "Free",
    priceId: null,
    description: "Perfect for individuals getting started",
    icon: Star,
    features: [
      "3 social accounts",
      "30 posts per month", 
      "Basic analytics",
      "Email support"
    ],
    limits: {
      users: 1,
      socialAccounts: 3,
      postsPerMonth: 30
    }
  },
  professional: {
    name: "Professional", 
    price: "$29/month",
    priceId: "price_professional_monthly", // Replace with actual Stripe price ID
    description: "Ideal for growing businesses and teams",
    icon: Zap,
    features: [
      "10 social accounts",
      "500 posts per month",
      "Advanced analytics", 
      "Team collaboration (5 users)",
      "Priority support",
      "Scheduling automation"
    ],
    limits: {
      users: 5,
      socialAccounts: 10,
      postsPerMonth: 500
    }
  },
  enterprise: {
    name: "Enterprise",
    price: "$99/month", 
    priceId: "price_enterprise_monthly", // Replace with actual Stripe price ID
    description: "For large organizations with advanced needs",
    icon: Building,
    features: [
      "Unlimited social accounts",
      "Unlimited posts",
      "Custom analytics & reporting",
      "Unlimited team members",
      "24/7 phone support",
      "Custom integrations",
      "Dedicated account manager"
    ],
    limits: {
      users: -1, // unlimited
      socialAccounts: -1, // unlimited
      postsPerMonth: -1 // unlimited
    }
  }
};

const CheckoutForm = ({ priceId, organizationId }: { priceId: string; organizationId: number }) => {
  const stripe = useStripe();
  const elements = useElements();
  const { toast } = useToast();
  const [isProcessing, setIsProcessing] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!stripe || !elements) {
      return;
    }

    setIsProcessing(true);

    try {
      const { error } = await stripe.confirmPayment({
        elements,
        confirmParams: {
          return_url: `${window.location.origin}/dashboard?subscription=success`,
        },
      });

      if (error) {
        toast({
          title: "Payment Failed",
          description: error.message,
          variant: "destructive",
        });
      } else {
        toast({
          title: "Subscription Activated!",
          description: "Your subscription has been successfully activated.",
        });
      }
    } catch (error) {
      toast({
        title: "Payment Error",
        description: "An unexpected error occurred. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <PaymentElement />
      <Button 
        type="submit" 
        disabled={!stripe || isProcessing} 
        className="w-full"
      >
        {isProcessing ? "Processing..." : "Subscribe Now"}
      </Button>
    </form>
  );
};

export default function Subscription() {
  const [user, setUser] = useState<any>(null);
  const [organization, setOrganization] = useState<any>(null);
  const [selectedTier, setSelectedTier] = useState<string | null>(null);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  useEffect(() => {
    fetchUserAndOrganization();
  }, []);

  const fetchUserAndOrganization = async () => {
    try {
      const userResponse = await apiRequest("GET", "/api/auth/user");
      const userData = await userResponse.json();
      setUser(userData);

      if (userData.currentOrganizationId) {
        const orgResponse = await apiRequest("GET", `/api/organizations/${userData.currentOrganizationId}`);
        const orgData = await orgResponse.json();
        setOrganization(orgData);
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to load account information",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleUpgrade = async (tierKey: string) => {
    if (!organization) {
      toast({
        title: "Error",
        description: "Organization not found",
        variant: "destructive",
      });
      return;
    }

    const tier = SUBSCRIPTION_TIERS[tierKey as keyof typeof SUBSCRIPTION_TIERS];
    if (!tier.priceId) {
      toast({
        title: "Info",
        description: "You're already on the free plan",
      });
      return;
    }

    try {
      setSelectedTier(tierKey);
      
      const response = await apiRequest("POST", "/api/billing/create-subscription", {
        organizationId: organization.id,
        priceId: tier.priceId,
      });
      
      const data = await response.json();
      setClientSecret(data.clientSecret);
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to create subscription",
        variant: "destructive",
      });
      setSelectedTier(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full" />
      </div>
    );
  }

  if (clientSecret && selectedTier) {
    const selectedTierData = SUBSCRIPTION_TIERS[selectedTier as keyof typeof SUBSCRIPTION_TIERS];
    
    return (
      <div className="max-w-2xl mx-auto p-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <selectedTierData.icon className="w-6 h-6" />
              Subscribe to {selectedTierData.name}
            </CardTitle>
            <CardDescription>
              Complete your payment to activate your {selectedTierData.name} subscription
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Elements 
              stripe={stripePromise} 
              options={{ 
                clientSecret,
                appearance: {
                  theme: 'stripe',
                }
              }}
            >
              <CheckoutForm priceId={selectedTierData.priceId!} organizationId={organization.id} />
            </Elements>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto p-6">
      <div className="text-center mb-8">
        <h1 className="text-3xl font-bold mb-4">Choose Your Plan</h1>
        <p className="text-muted-foreground">
          Select the perfect plan for your social media management needs
        </p>
        {organization && (
          <div className="mt-4 p-4 bg-muted rounded-lg">
            <p className="text-sm">
              Current plan: <Badge variant="outline">{organization.subscriptionTier}</Badge>
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Organization: {organization.name}
            </p>
          </div>
        )}
      </div>

      <div className="grid md:grid-cols-3 gap-6">
        {Object.entries(SUBSCRIPTION_TIERS).map(([key, tier]) => {
          const Icon = tier.icon;
          const isCurrentPlan = organization?.subscriptionTier === key;
          const isUpgrade = organization && 
            (organization.subscriptionTier === 'starter' && key !== 'starter') ||
            (organization.subscriptionTier === 'professional' && key === 'enterprise');

          return (
            <Card key={key} className={`relative ${key === 'professional' ? 'border-primary' : ''}`}>
              {key === 'professional' && (
                <div className="absolute -top-3 left-1/2 transform -translate-x-1/2">
                  <Badge className="bg-primary text-primary-foreground">Most Popular</Badge>
                </div>
              )}
              
              <CardHeader className="text-center">
                <div className="mx-auto w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center mb-4">
                  <Icon className="w-6 h-6 text-primary" />
                </div>
                <CardTitle>{tier.name}</CardTitle>
                <div className="text-3xl font-bold">{tier.price}</div>
                <CardDescription>{tier.description}</CardDescription>
              </CardHeader>
              
              <CardContent className="space-y-4">
                <ul className="space-y-2">
                  {tier.features.map((feature, index) => (
                    <li key={index} className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-green-500" />
                      <span className="text-sm">{feature}</span>
                    </li>
                  ))}
                </ul>
                
                <Button 
                  className="w-full" 
                  variant={isCurrentPlan ? "outline" : "default"}
                  disabled={isCurrentPlan}
                  onClick={() => handleUpgrade(key)}
                >
                  {isCurrentPlan ? "Current Plan" : isUpgrade ? "Upgrade" : "Get Started"}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="mt-12 text-center text-sm text-muted-foreground">
        <p>All plans include a 14-day free trial. Cancel anytime.</p>
        <p>Need a custom enterprise solution? <a href="#" className="text-primary hover:underline">Contact sales</a></p>
      </div>
    </div>
  );
}