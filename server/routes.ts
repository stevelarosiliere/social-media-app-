import type { Express } from "express";
import { createServer, type Server } from "http";
import Stripe from "stripe";
import { storage } from "./storage";
import { setupAuth, isAuthenticated } from "./replitAuth";
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { insertPostSchema, insertMessageSchema, insertCommentSchema, insertSocialAccountSchema, users } from "@shared/schema";
import { eq, desc, and, sql, lt } from "drizzle-orm";
import { db } from "./db";
import { z } from "zod";

const AYRSHARE_API_KEY = process.env.AYRSHARE_API_KEY || process.env.AYRSHARE_API_KEY_ENV_VAR || "";
const AYRSHARE_BASE_URL = "https://api.ayrshare.com";

// Configure multer for file uploads (memory storage for processing)
const upload = multer({ 
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 100 * 1024 * 1024, // 100MB limit
  }
});

// Helper function for Ayrshare API calls
async function ayrshareRequest(endpoint: string, method: string = "GET", data?: any, profileKey?: string) {
  const headers: Record<string, string> = {
    "Authorization": `Bearer ${AYRSHARE_API_KEY}`,
    "Content-Type": "application/json",
  };

  // Add profile key if provided
  if (profileKey) {
    headers["Profile-Key"] = profileKey;
  }

  const response = await fetch(`${AYRSHARE_BASE_URL}/api/${endpoint}`, {
    method,
    headers,
    body: data ? JSON.stringify(data) : undefined,
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error(`Ayrshare API error details: ${response.status} ${response.statusText}`, errorText);
    throw new Error(`Ayrshare API error: ${response.status} ${response.statusText} - ${errorText}`);
  }

  return response.json();
}

// Initialize Stripe
if (!process.env.STRIPE_SECRET_KEY) {
  throw new Error('Missing required Stripe secret: STRIPE_SECRET_KEY');
}
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
  apiVersion: "2024-11-20.acacia",
});

export async function registerRoutes(app: Express): Promise<Server> {
  // Setup authentication middleware
  await setupAuth(app);

  // Authentication routes with organization setup
  app.get('/api/auth/user', isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const user = await storage.getUser(userId);
      
      // If user doesn't have an organization, create a personal one
      if (user && !user.currentOrganizationId) {
        const userOrgs = await storage.getUserOrganizations(userId);
        let organization;
        
        if (userOrgs.length === 0) {
          // Create a personal organization for the user
          const orgName = user.firstName && user.lastName ? 
            `${user.firstName} ${user.lastName}` : 
            user.email?.split('@')[0] || 'Personal';
          
          const slug = `${orgName.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${Date.now()}`;
          
          organization = await storage.createOrganization({
            name: orgName,
            slug,
            description: "Personal workspace",
            subscriptionTier: "starter",
            subscriptionStatus: "active",
            billingEmail: user.email,
            maxUsers: 1,
            maxSocialAccounts: 3,
            maxPostsPerMonth: 30,
          });
          
          // Add user as organization owner
          await storage.createOrganizationUser({
            organizationId: organization.id,
            userId: userId,
            role: "owner",
            joinedAt: new Date(),
            status: "active",
          });
        } else {
          organization = userOrgs[0];
        }
        
        // Update user's current organization
        const updatedUser = await storage.updateUserCurrentOrganization(userId, organization.id);
        res.json(updatedUser);
      } else {
        res.json(user);
      }
    } catch (error) {
      console.error("Error fetching user:", error);
      res.status(500).json({ message: "Failed to fetch user" });
    }
  });

  // Organization management routes
  app.get('/api/organizations', isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const organizations = await storage.getUserOrganizations(userId);
      res.json(organizations);
    } catch (error) {
      console.error("Error fetching organizations:", error);
      res.status(500).json({ message: "Failed to fetch organizations" });
    }
  });

  app.get('/api/organizations/:id', isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const organizationId = parseInt(req.params.id);
      
      // Check if user is member of this organization
      const orgUser = await storage.getOrganizationUser(organizationId, userId);
      if (!orgUser) {
        return res.status(403).json({ message: "Access denied to this organization" });
      }
      
      const organization = await storage.getOrganization(organizationId);
      res.json(organization);
    } catch (error) {
      console.error("Error fetching organization:", error);
      res.status(500).json({ message: "Failed to fetch organization" });
    }
  });

  app.post('/api/organizations', isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const { name, description } = req.body;
      
      if (!name) {
        return res.status(400).json({ message: "Organization name is required" });
      }
      
      const slug = `${name.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${Date.now()}`;
      
      const organization = await storage.createOrganization({
        name,
        slug,
        description,
        subscriptionTier: "starter",
        subscriptionStatus: "active",
        maxUsers: 1,
        maxSocialAccounts: 3,
        maxPostsPerMonth: 30,
      });
      
      // Add user as organization owner
      await storage.createOrganizationUser({
        organizationId: organization.id,
        userId: userId,
        role: "owner",
        joinedAt: new Date(),
        status: "active",
      });
      
      res.json(organization);
    } catch (error) {
      console.error("Error creating organization:", error);
      res.status(500).json({ message: "Failed to create organization" });
    }
  });

  // Stripe billing routes
  app.post('/api/billing/create-subscription', isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const { organizationId, priceId } = req.body;
      
      // Check if user can manage billing for this organization
      const orgUser = await storage.getOrganizationUser(organizationId, userId);
      if (!orgUser || !['owner', 'admin'].includes(orgUser.role)) {
        return res.status(403).json({ message: "Access denied for billing management" });
      }
      
      const organization = await storage.getOrganization(organizationId);
      if (!organization) {
        return res.status(404).json({ message: "Organization not found" });
      }
      
      let stripeCustomerId = organization.stripeCustomerId;
      
      // Create Stripe customer if doesn't exist
      if (!stripeCustomerId) {
        const customer = await stripe.customers.create({
          email: organization.billingEmail,
          name: organization.name,
          metadata: {
            organizationId: organizationId.toString(),
          },
        });
        stripeCustomerId = customer.id;
        
        // Update organization with Stripe customer ID
        await storage.updateOrganization(organizationId, {
          stripeCustomerId: stripeCustomerId,
        });
      }
      
      // Create subscription
      const subscription = await stripe.subscriptions.create({
        customer: stripeCustomerId,
        items: [{ price: priceId }],
        payment_behavior: 'default_incomplete',
        payment_settings: { save_default_payment_method: 'on_subscription' },
        expand: ['latest_invoice.payment_intent'],
      });
      
      // Store subscription in database
      await storage.createSubscription({
        organizationId,
        stripeSubscriptionId: subscription.id,
        stripePriceId: priceId,
        stripeCustomerId: stripeCustomerId,
        status: subscription.status,
        currentPeriodStart: new Date(subscription.current_period_start * 1000),
        currentPeriodEnd: new Date(subscription.current_period_end * 1000),
        metadata: subscription.metadata,
      });
      
      // Update organization with subscription info
      await storage.updateOrganization(organizationId, {
        stripeSubscriptionId: subscription.id,
        subscriptionStatus: subscription.status,
      });
      
      res.json({
        subscriptionId: subscription.id,
        clientSecret: subscription.latest_invoice?.payment_intent?.client_secret,
      });
    } catch (error) {
      console.error("Error creating subscription:", error);
      res.status(500).json({ message: "Failed to create subscription" });
    }
  });

  app.post('/api/billing/webhook', async (req, res) => {
    const sig = req.headers['stripe-signature'];
    let event;
    
    try {
      event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET || '');
    } catch (err) {
      console.log(`Webhook signature verification failed.`, err);
      return res.status(400).send(`Webhook Error: ${err}`);
    }
    
    // Handle the event
    switch (event.type) {
      case 'invoice.payment_succeeded':
        const invoice = event.data.object;
        // Update subscription status
        break;
      case 'subscription.updated':
        const subscription = event.data.object;
        // Update subscription in database
        break;
      default:
        console.log(`Unhandled event type ${event.type}`);
    }
    
    res.json({ received: true });
  });

  // Generate JWT for social account connection
  app.post('/api/generate-jwt', isAuthenticated, async (req: any, res) => {
    console.log('=== GENERATE JWT ENDPOINT CALLED ===');
    try {
      const userId = req.user.claims.sub;
      console.log('User ID:', userId);
      
      // Get user to retrieve profile key
      const user = await storage.getUser(userId);
      console.log('User found:', !!user);
      
      if (!user || !user.ayrshareProfileKey) {
        console.log('User has no profile key');
        return res.status(400).json({ 
          success: false, 
          message: 'User must create a social profile first' 
        });
      }

      console.log('Profile key found:', user.ayrshareProfileKey);

      // Read the RSA private key from file
      const privateKeyPath = path.join(process.cwd(), 'server', 'keys', 'id-fag98-private-key.key');
      
      let privateKey: string;
      try {
        privateKey = fs.readFileSync(privateKeyPath, 'utf8');
        console.log('Private key loaded successfully');
      } catch (error) {
        console.error('Error reading private key:', error);
        return res.status(500).json({ 
          success: false, 
          message: 'Failed to load private key' 
        });
      }

      // Generate JWT with Ayrshare API
      const jwtPayload = {
        domain: 'id-fag98',
        privateKey: privateKey,
        profileKey: user.ayrshareProfileKey
      };

      console.log('About to call Ayrshare JWT API...');
      console.log('Domain:', jwtPayload.domain);
      console.log('Profile Key:', jwtPayload.profileKey);
      console.log('Private Key length:', privateKey.length);

      const jwtResponse = await ayrshareRequest('/profiles/generateJWT', 'POST', jwtPayload);
      console.log('Ayrshare JWT Response:', jwtResponse);

      if (jwtResponse.status === 'success') {
        // Use the URL provided by Ayrshare API
        const ssoUrl = jwtResponse.url || `https://profile.ayrshare.com/social-accounts?domain=id-fag98&jwt=${jwtResponse.token}`;
        
        res.json({
          success: true,
          token: jwtResponse.token,
          ssoUrl: ssoUrl,
          expiresIn: jwtResponse.expiresIn || '5m'
        });
      } else {
        console.error('JWT generation failed:', jwtResponse);
        res.status(400).json({ 
          success: false, 
          message: 'Failed to generate JWT',
          error: jwtResponse
        });
      }

    } catch (error) {
      console.error('JWT generation error:', error);
      res.status(500).json({ 
        success: false, 
        message: 'Internal server error',
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
    console.log('=== END GENERATE JWT ENDPOINT ===');
  });

  // Create Ayrshare social profile
  app.post('/api/create-social-profile', isAuthenticated, async (req: any, res) => {
    console.log('=== CREATE SOCIAL PROFILE ENDPOINT CALLED ===');
    try {
      const userId = req.user.claims.sub;
      console.log('User ID:', userId);
      
      const user = await storage.getUser(userId);
      console.log('User found:', !!user);
      
      if (!user) {
        console.log('User not found in database');
        return res.status(404).json({ message: "User not found" });
      }

      // Check if user already has a profile key - if so, return existing profile info
      if (user.ayrshareProfileKey) {
        console.log('User already has profile key:', user.ayrshareProfileKey);
        return res.json({
          success: true,
          profileKey: user.ayrshareProfileKey,
          refId: user.ayrshareRefId,
          title: user.firstName && user.lastName ? `${user.firstName} ${user.lastName}` : user.email,
          message: "User already has a social profile"
        });
      }

      // Create profile title using user's name or email with timestamp to avoid conflicts
      const baseTitle = user.firstName && user.lastName 
        ? `${user.firstName} ${user.lastName}` 
        : user.email || `User ${userId}`;
      const profileTitle = `${baseTitle} - ${Date.now()}`;
      
      console.log('Profile title:', profileTitle);
      console.log('About to call Ayrshare API...');
      console.log('API Key exists:', !!AYRSHARE_API_KEY);
      console.log('API URL:', `${AYRSHARE_BASE_URL}/profiles`);

      // Call Ayrshare API to create profile
      const ayrshareResponse = await ayrshareRequest('/profiles', 'POST', {
        title: profileTitle
      });

      console.log('Ayrshare API Response:', JSON.stringify(ayrshareResponse, null, 2));

      if (ayrshareResponse.status === 'success') {
        console.log('Updating user with profileKey:', ayrshareResponse.profileKey, 'refId:', ayrshareResponse.refId);
        
        // Update user with profile key and refId
        const updatedUser = await storage.updateUserAyrshareProfile(
          userId, 
          ayrshareResponse.profileKey, 
          ayrshareResponse.refId
        );

        console.log('Updated user:', updatedUser);

        res.json({
          success: true,
          profileKey: ayrshareResponse.profileKey,
          refId: ayrshareResponse.refId,
          title: ayrshareResponse.title,
          user: updatedUser
        });
      } else {
        console.log('Ayrshare API failed:', ayrshareResponse);
        res.status(400).json({ 
          message: "Failed to create social profile", 
          error: ayrshareResponse 
        });
      }
    } catch (error) {
      console.error("Error creating social profile:", error);
      console.error("Error stack:", (error as Error).stack);
      res.status(500).json({ 
        message: "Failed to create social profile",
        error: (error as Error).message
      });
    }
    console.log('=== END CREATE SOCIAL PROFILE ENDPOINT ===');
  });

  // Refresh user profile and social accounts status
  app.get("/api/refresh-status", isAuthenticated, async (req: any, res) => {
    console.log('=== REFRESH STATUS ENDPOINT CALLED ===');
    try {
      const userId = req.user.claims.sub;
      console.log('User ID:', userId);

      // Get user to ensure they have an Ayrshare profile
      const user = await storage.getUser(userId);
      if (!user?.ayrshareProfileKey) {
        return res.status(400).json({ 
          message: "No Ayrshare profile found. Please connect accounts first." 
        });
      }

      console.log('Making request to Ayrshare /api/user...');
      console.log('Profile Key:', user.ayrshareProfileKey);

      // Call Ayrshare /api/user endpoint
      const response = await ayrshareRequest('/api/user', 'GET', null, user.ayrshareProfileKey);
      console.log('Ayrshare User Response:', response);

      if (response) {
        // Store user profile data
        const profileData = {
          userId,
          activeSocialAccounts: response.activeSocialAccounts || [],
          email: response.email,
          lastApiCall: response.lastApiCall ? new Date(response.lastApiCall) : null,
          messagingEnabled: response.messagingEnabled || false,
          monthlyApiCalls: response.monthlyApiCalls || 0,
          monthlyPostCount: response.monthlyPostCount || 0,
          monthlyPostQuota: response.monthlyPostQuota || 0,
          refId: response.refId,
          title: response.title,
          lastUpdated: response.lastUpdated ? new Date(response.lastUpdated) : null,
          nextUpdate: response.nextUpdate ? new Date(response.nextUpdate) : null,
          rawData: response,
        };

        // Save user profile data to database
        const profile = await storage.upsertUserProfile(profileData);
        console.log('Saved user profile:', profile.id);

        // Update social accounts from displayNames
        if (response.displayNames && response.displayNames.length > 0) {
          await storage.updateSocialAccountsFromAyrshare(userId, response.displayNames);
          console.log('Updated social accounts:', response.displayNames.length);
        }

        // Get updated social accounts
        const socialAccounts = await storage.getSocialAccounts(userId);

        res.json({
          success: true,
          profile: {
            activeSocialAccounts: response.activeSocialAccounts,
            monthlyPostCount: response.monthlyPostCount,
            monthlyPostQuota: response.monthlyPostQuota,
            messagingEnabled: response.messagingEnabled,
            connectedAccountsCount: response.displayNames?.length || 0,
          },
          socialAccounts,
          message: `Successfully refreshed status. Found ${response.displayNames?.length || 0} connected accounts.`
        });
      } else {
        res.status(400).json({ 
          message: "Failed to fetch user profile data from Ayrshare" 
        });
      }
    } catch (error: any) {
      console.error("Error refreshing status:", error);
      res.status(500).json({ 
        message: "Failed to refresh status",
        error: error.message
      });
    }
    console.log('=== END REFRESH STATUS ENDPOINT ===');
  });

  // Dashboard analytics
  app.get("/api/dashboard/metrics", isAuthenticated, async (req: any, res) => {
    try {
      // Get user's posts and analytics
      const userId = req.user.claims.sub;
      const posts = await storage.getPosts(userId);
      const analytics = await storage.getAnalytics(userId);
      const socialAccounts = await storage.getSocialAccounts(userId);
      const messages = await storage.getMessages(userId);

      // Calculate metrics
      const totalPosts = posts.length;
      const scheduledPosts = posts.filter(p => p.status === "scheduled").length;
      const connectedAccounts = socialAccounts.length; // All accounts in DB are connected
      const unreadMessages = messages.filter(m => !m.isRead).length;

      // Mock analytics data (in real app, this would come from Ayrshare analytics)
      const totalEngagement = posts.reduce((sum, post) => {
        const metrics = post.metrics as any;
        return sum + (metrics?.totalEngagement || 0);
      }, 0);

      // Mock follower and view counts (would come from Ayrshare analytics)
      const totalFollowers = connectedAccounts > 0 ? 247000 : 0; // Mock data
      const totalViews = connectedAccounts > 0 ? 1850000 : 0; // Mock data

      res.json({
        totalPosts,
        totalEngagement,
        totalFollowers,
        totalViews,
        connectedAccounts,
        scheduledPosts,
        unreadMessages,
        recentActivity: posts.slice(-5).map(post => ({
          id: post.id,
          content: post.content.substring(0, 50) + "...",
          status: post.status,
          platforms: post.platforms,
          createdAt: post.createdAt,
        }))
      });
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch dashboard metrics" });
    }
  });

  // Get analytics data
  app.get("/api/analytics", async (req, res) => {
    try {
      // Fetch analytics from Ayrshare
      const analyticsData = await ayrshareRequest("/analytics/post");
      res.json(analyticsData);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch analytics data" });
    }
  });

  // Posts endpoints
  app.get("/api/posts", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const posts = await storage.getPosts(userId);
      res.json(posts);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch posts" });
    }
  });

  app.post("/api/posts", isAuthenticated, upload.array('files'), async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const files = req.files as Express.Multer.File[] || [];
      
      console.log("=== POST CREATION ENDPOINT ===");
      console.log("User ID:", userId);
      console.log("Files received:", files.length);
      
      // Parse platforms from JSON string
      const platforms = req.body.platforms ? JSON.parse(req.body.platforms) : [];
      
      const postData = insertPostSchema.parse({
        content: req.body.content,
        platforms,
        scheduledAt: req.body.scheduledAt ? new Date(req.body.scheduledAt) : null,
        status: req.body.status,
        userId: userId,
        mediaUrls: [], // Will be populated after file upload
      });

      console.log("Post data:", postData);

      // Handle file uploads using Ayrshare presigned URL workflow
      const mediaUrls: string[] = [];
      
      if (files && files.length > 0) {
        console.log("Processing file uploads...");
        
        // Get user's profile key for Ayrshare API
        const user = await storage.getUser(userId);
        if (!user?.ayrshareProfileKey) {
          throw new Error("User profile key not found. Please connect your social accounts first.");
        }

        for (const file of files) {
          try {
            console.log(`Uploading file: ${file.originalname} (${file.size} bytes)`);
            
            // Step 1: Get presigned URL from Ayrshare
            const uploadUrlResponse = await ayrshareRequest(
              `/media/uploadUrl?fileName=${encodeURIComponent(file.originalname)}&contentType=${encodeURIComponent(file.mimetype)}`,
              "GET",
              undefined,
              user.ayrshareProfileKey
            );
            
            if (!uploadUrlResponse.uploadUrl) {
              throw new Error("Failed to get upload URL from Ayrshare");
            }
            
            console.log("Got presigned URL:", uploadUrlResponse.uploadUrl);
            
            // Step 2: Upload file to presigned URL
            const uploadResponse = await fetch(uploadUrlResponse.uploadUrl, {
              method: 'PUT',
              body: file.buffer,
              headers: {
                'Content-Type': file.mimetype,
              }
            });
            
            if (!uploadResponse.ok) {
              throw new Error(`Failed to upload file: ${uploadResponse.status} ${uploadResponse.statusText}`);
            }
            
            console.log("File uploaded successfully");
            
            // Step 3: Use the accessUrl from the response
            if (uploadUrlResponse.accessUrl) {
              mediaUrls.push(uploadUrlResponse.accessUrl);
              console.log("Media URL added:", uploadUrlResponse.accessUrl);
            }
            
          } catch (fileError: any) {
            console.error(`Error uploading file ${file.originalname}:`, fileError);
            throw new Error(`Failed to upload file ${file.originalname}: ${fileError.message}`);
          }
        }
      }

      // Update post data with uploaded media URLs
      const finalPostData = {
        ...postData,
        mediaUrls: mediaUrls.length > 0 ? mediaUrls : null
      };

      // Create post in storage
      const post = await storage.createPost(finalPostData);
      console.log("Post created in storage with ID:", post.id);

      // If not a draft, publish to Ayrshare
      if (finalPostData.status !== "draft") {
        try {
          // Prepare Ayrshare API payload according to their documentation
          const ayrsharePayload: any = {
            post: finalPostData.content,
            platforms: finalPostData.platforms
          };

          console.log("Using standard Ayrshare account (no profile key needed)");

          // Add optional parameters if they exist
          if (finalPostData.mediaUrls && finalPostData.mediaUrls.length > 0) {
            ayrsharePayload.mediaUrls = finalPostData.mediaUrls;
          }

          if (finalPostData.scheduledAt) {
            ayrsharePayload.scheduleDate = finalPostData.scheduledAt.toISOString();
          }

          // Add media URLs if they exist (already processed during file upload step)
          if (finalPostData.mediaUrls && finalPostData.mediaUrls.length > 0) {
            ayrsharePayload.mediaUrls = finalPostData.mediaUrls;
            console.log("Adding media URLs to payload:", finalPostData.mediaUrls);
          }

          console.log("Ayrshare payload:", ayrsharePayload);

          // Make the API call to Ayrshare without profile key (standard account)
          const ayrshareResponse = await ayrshareRequest("post", "POST", ayrsharePayload);
          console.log("Ayrshare response:", ayrshareResponse);
          
          if (ayrshareResponse.status === "success") {
            // Update post with Ayrshare ID and publish status
            await storage.updatePost(post.id, {
              ayrshareId: ayrshareResponse.id,
              status: "published",
              publishedAt: new Date(),
            });
            console.log("Post successfully published to platforms:", finalPostData.platforms);
          } else {
            // Handle partial success or errors
            await storage.updatePost(post.id, { 
              status: "failed",
              ayrshareId: ayrshareResponse.id 
            });
            console.log("Post failed to publish:", ayrshareResponse.errors);
          }
        } catch (ayrshareError: any) {
          console.error("Ayrshare API error:", ayrshareError);
          // Update post status to failed
          await storage.updatePost(post.id, { status: "failed" });
          
          // Return a more specific error message
          const errorMessage = ayrshareError.message || "Failed to publish to social platforms";
          return res.status(400).json({ 
            message: errorMessage,
            postId: post.id,
            platforms: finalPostData.platforms 
          });
        }
      }

      const updatedPost = await storage.getPost(post.id);
      console.log("=== END POST CREATION ===");
      res.json(updatedPost);
    } catch (error: any) {
      console.error("Post creation error:", error);
      res.status(400).json({ 
        message: error.message || "Failed to create post",
        details: error.issues || undefined
      });
    }
  });

  app.delete("/api/posts/:id", async (req, res) => {
    try {
      const postId = parseInt(req.params.id);
      const post = await storage.getPost(postId);
      
      if (!post) {
        return res.status(404).json({ message: "Post not found" });
      }

      // If post was published via Ayrshare, delete it there too
      if (post.ayrshareId) {
        try {
          await ayrshareRequest(`/delete/${post.ayrshareId}`, "DELETE");
        } catch (error) {
          console.error("Failed to delete from Ayrshare:", error);
        }
      }

      const deleted = await storage.deletePost(postId);
      if (deleted) {
        res.json({ success: true });
      } else {
        res.status(404).json({ message: "Post not found" });
      }
    } catch (error) {
      res.status(500).json({ message: "Failed to delete post" });
    }
  });

  // Messages endpoints - Fetch from Ayrshare API
  app.get("/api/messages", isAuthenticated, async (req: any, res) => {
    console.log('=== MESSAGES ENDPOINT ===');
    try {
      const userId = req.user.claims.sub;
      console.log('User ID:', userId);

      // Get user profile for Ayrshare access
      const user = await storage.getUser(userId);
      if (!user?.ayrshareProfileKey) {
        return res.status(400).json({ 
          message: "Ayrshare profile not found. Please connect your social accounts first." 
        });
      }

      // Get connected social accounts to check which platforms support messaging
      const socialAccounts = await storage.getSocialAccounts(userId);
      const messagingPlatforms = socialAccounts
        .filter(account => 
          account.isConnected && 
          ['facebook', 'instagram', 'twitter'].includes(account.platform.toLowerCase())
        )
        .map(account => account.platform.toLowerCase());

      console.log('Messaging platforms:', messagingPlatforms);

      if (messagingPlatforms.length === 0) {
        return res.json({
          message: "No messaging platforms connected. Connect Facebook, Instagram, or Twitter to view messages.",
          conversations: {}
        });
      }

      const allConversations: any = {};
      const errors: any[] = [];

      // Fetch messages from each connected messaging platform
      for (const platform of messagingPlatforms) {
        try {
          console.log(`Fetching messages for platform: ${platform}`);
          
          const messagesResponse = await ayrshareRequest(
            `messages/${platform}`,
            "GET",
            undefined,
            user.ayrshareProfileKey
          );

          console.log(`${platform} messages response:`, messagesResponse);

          if (messagesResponse?.status === 'success' && messagesResponse.messages) {
            // Store messages in database for caching
            for (const message of messagesResponse.messages) {
              try {
                await storage.createMessage({
                  userId: userId,
                  organizationId: user.currentOrganizationId || 1,
                  content: message.message || '',
                  platform: platform,
                  conversationId: message.conversationId || message.id,
                  senderId: message.senderId || '',
                  senderName: message.senderDetails?.name || 'Unknown',
                  isRead: false,
                  isFromUser: message.action === 'sent',
                });
              } catch (dbError) {
                // Continue if message already exists
                console.log('Message already exists or DB error:', dbError);
              }
            }

            // Group by conversation for the platform
            allConversations[platform] = {
              conversations: messagesResponse.conversationsDetails || [],
              messages: messagesResponse.messages || []
            };
          } else {
            errors.push({
              platform,
              error: messagesResponse?.message || 'Unknown error',
              details: messagesResponse
            });
          }
        } catch (error) {
          console.error(`Error fetching ${platform} messages:`, error);
          errors.push({
            platform,
            error: error instanceof Error ? error.message : 'Unknown error'
          });
        }
      }

      console.log('=== END MESSAGES ENDPOINT ===');
      
      res.json({
        conversations: allConversations,
        errors: errors.length > 0 ? errors : undefined,
        messagingEnabled: messagingPlatforms.length > 0
      });

    } catch (error) {
      console.error("Messages error:", error);
      res.status(500).json({ 
        message: "Failed to fetch messages",
        error: error instanceof Error ? error.message : "Unknown error"
      });
    }
  });

  app.get("/api/messages/:conversationId", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const messages = await storage.getMessagesByConversation(
        userId, 
        req.params.conversationId
      );
      res.json(messages);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch conversation" });
    }
  });

  app.post("/api/messages", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const messageData = insertMessageSchema.parse({
        ...req.body,
        userId: userId,
        isFromUser: true,
      });

      const message = await storage.createMessage(messageData);
      
      // In a real implementation, you would send the message via Ayrshare's Messages API
      // For now, we'll just store it locally
      
      res.json(message);
    } catch (error) {
      res.status(400).json({ message: "Failed to send message" });
    }
  });

  app.patch("/api/messages/:id/read", async (req, res) => {
    try {
      const messageId = parseInt(req.params.id);
      const success = await storage.markMessageAsRead(messageId);
      
      if (success) {
        res.json({ success: true });
      } else {
        res.status(404).json({ message: "Message not found" });
      }
    } catch (error) {
      res.status(500).json({ message: "Failed to mark message as read" });
    }
  });

  // Comments endpoints
  app.get("/api/comments", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const comments = await storage.getComments(userId);
      res.json(comments);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch comments" });
    }
  });

  app.patch("/api/comments/:id/read", async (req, res) => {
    try {
      const commentId = parseInt(req.params.id);
      const success = await storage.markCommentAsRead(commentId);
      
      if (success) {
        res.json({ success: true });
      } else {
        res.status(404).json({ message: "Comment not found" });
      }
    } catch (error) {
      res.status(500).json({ message: "Failed to mark comment as read" });
    }
  });

  app.patch("/api/comments/:id/reply", async (req, res) => {
    try {
      const commentId = parseInt(req.params.id);
      const { reply } = req.body;
      
      // In a real implementation, you would post the reply via Ayrshare
      // For now, we'll just mark it as replied
      const success = await storage.markCommentAsReplied(commentId);
      
      if (success) {
        res.json({ success: true });
      } else {
        res.status(404).json({ message: "Comment not found" });
      }
    } catch (error) {
      res.status(500).json({ message: "Failed to reply to comment" });
    }
  });

  // Social accounts endpoints - Get real connected accounts from Ayrshare
  app.get("/api/social-accounts", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      console.log("=== SOCIAL ACCOUNTS ENDPOINT ===");
      console.log("User ID:", userId);
      
      // Get connected accounts from Ayrshare - use standard API for non-business accounts
      try {
        const ayrshareResponse = await ayrshareRequest("user", "GET");
        console.log("Ayrshare user response:", JSON.stringify(ayrshareResponse, null, 2));
        
        // Parse the Ayrshare response - it doesn't have a status field, check for data directly
        if (ayrshareResponse && (ayrshareResponse.activeSocialAccounts || ayrshareResponse.displayNames)) {
          const connectedAccounts = [];
          
          // Use displayNames array which has detailed account information
          if (ayrshareResponse.displayNames && Array.isArray(ayrshareResponse.displayNames)) {
            for (const accountData of ayrshareResponse.displayNames) {
              connectedAccounts.push({
                id: `${accountData.platform}_${userId}`, 
                userId: userId,
                platform: accountData.platform.toLowerCase(),
                accountId: accountData.id || accountData.username || accountData.platform,
                accountName: accountData.displayName || accountData.pageName || accountData.username || `${accountData.platform} Account`,
                isConnected: true,
                profileUrl: accountData.profileUrl,
                followerCount: 0, // Ayrshare doesn't provide follower count in this endpoint
                verified: false,
                createdAt: accountData.created || new Date().toISOString(),
              });
            }
          }
          
          // Fallback: use activeSocialAccounts array for platforms without detailed info
          if (ayrshareResponse.activeSocialAccounts && Array.isArray(ayrshareResponse.activeSocialAccounts)) {
            for (const platform of ayrshareResponse.activeSocialAccounts) {
              // Add platform if not already in the list from displayNames
              if (!connectedAccounts.find(acc => acc.platform === platform.toLowerCase())) {
                connectedAccounts.push({
                  id: `${platform}_${userId}`,
                  userId: userId,
                  platform: platform.toLowerCase(),
                  accountId: platform,
                  accountName: `${platform} Account`,
                  isConnected: true,
                  profileUrl: null,
                  followerCount: 0,
                  verified: false,
                  createdAt: new Date().toISOString(),
                });
              }
            }
          }
          
          console.log("Connected accounts found:", connectedAccounts.length);
          console.log("Account details:", connectedAccounts);
          res.json(connectedAccounts);
        } else {
          console.log("No connected accounts found in Ayrshare response");
          res.json([]);
        }
      } catch (ayrshareError) {
        console.error("Error fetching from Ayrshare:", ayrshareError);
        // For standard accounts, return empty array since no accounts are connected yet
        console.log("No connected accounts found - returning empty array");
        res.json([]);
      }
    } catch (error) {
      console.error("Error fetching social accounts:", error);
      res.status(500).json({ message: "Failed to fetch social accounts" });
    }
  });

  app.post("/api/social-accounts/connect", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const { platform } = req.body;
      
      if (!platform) {
        return res.status(400).json({ message: "Platform is required" });
      }

      // For standard Ayrshare accounts, use direct connection URLs without profile keys
      console.log(`Connecting ${platform} for standard Ayrshare account...`);
      
      // Standard Ayrshare connection URLs
      const connectUrls = {
        'facebook': 'https://app.ayrshare.com/connect/facebook',
        'instagram': 'https://app.ayrshare.com/connect/instagram', 
        'twitter': 'https://app.ayrshare.com/connect/twitter',
        'linkedin': 'https://app.ayrshare.com/connect/linkedin',
        'tiktok': 'https://app.ayrshare.com/connect/tiktok',
        'youtube': 'https://app.ayrshare.com/connect/youtube',
        'pinterest': 'https://app.ayrshare.com/connect/pinterest',
        'threads': 'https://app.ayrshare.com/connect/threads',
        'bluesky': 'https://app.ayrshare.com/connect/bluesky',
        'snapchat': 'https://app.ayrshare.com/connect/snapchat',
        'reddit': 'https://app.ayrshare.com/connect/reddit'
      };

      const authUrl = connectUrls[platform.toLowerCase()];
      
      if (!authUrl) {
        return res.status(400).json({ 
          message: `Platform ${platform} is not supported` 
        });
      }

      console.log(`Standard connection URL for ${platform}: ${authUrl}`);
      
      return res.json({
        success: true,
        authUrl: authUrl,
        message: `Connect your ${platform} account through Ayrshare`
      });

      // OLD BUSINESS PLAN CODE BELOW - keeping for reference when user upgrades
      /*
      // Get user to check if they have an Ayrshare profile
      const user = await storage.getUser(userId);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      let profileKey = user.ayrshareProfileKey;

      // If user doesn't have an Ayrshare profile, create one
      if (!profileKey) {
        try {
          // Create a unique title to avoid conflicts
          const baseTitle = `${user.firstName || 'User'} ${user.lastName || ''}`.trim() || user.email;
          const uniqueTitle = `${baseTitle} - ${Date.now()}`;
          
          const profileResponse = await fetch("https://api.ayrshare.com/api/profiles", {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${process.env.AYRSHARE_API_KEY}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              title: uniqueTitle,
            }),
          });

          const profileData = await profileResponse.json();
          console.log("Profile creation response:", profileData);

          if (!profileResponse.ok || profileData.status === 'error') {
            // If it's a duplicate title error, handle it gracefully
            if (profileData.code === 146) {
              console.log("Profile title already exists, trying with timestamp...");
              // Try again with a more unique title
              const retryTitle = `${baseTitle} - ${userId} - ${Date.now()}`;
              const retryResponse = await fetch("https://api.ayrshare.com/api/profiles", {
                method: "POST",
                headers: {
                  "Authorization": `Bearer ${process.env.AYRSHARE_API_KEY}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  title: retryTitle,
                }),
              });
              const retryData = await retryResponse.json();
              if (retryData.status === 'success') {
                profileKey = retryData.profileKey;
              } else {
                console.error("Failed to create Ayrshare profile after retry:", retryData);
                return res.status(500).json({ message: "Failed to create unique social media profile" });
              }
            } else {
              console.error("Failed to create Ayrshare profile:", profileData);
              return res.status(500).json({ message: "Failed to create social media profile" });
            }
          } else {
            profileKey = profileData.profileKey;
          }

          // Update user with the new profile key  
          const [updatedUser] = await db
            .update(users)
            .set({ ayrshareProfileKey: profileKey })
            .where(eq(users.id, userId))
            .returning();
        } catch (error) {
          console.error("Error creating Ayrshare profile:", error);
          return res.status(500).json({ message: "Failed to create social media profile" });
        }
      }

      // Use direct Ayrshare social connect URL (simpler approach)
      try {
        // Get the platform-specific connection URL from Ayrshare
        const connectResponse = await fetch(`https://api.ayrshare.com/api/profiles/social/${platform}`, {
          method: "GET",
          headers: {
            "Authorization": `Bearer ${process.env.AYRSHARE_API_KEY}`,
            "Profile-Key": profileKey,
            "Content-Type": "application/json",
          },
        });

        if (!connectResponse.ok) {
          // Fallback: Return generic platform-specific connect URL
          const fallbackUrl = `https://app.ayrshare.com/connect/${platform}?profileKey=${profileKey}`;
          console.log("Using fallback connect URL:", fallbackUrl);
          
          res.json({
            success: true,
            authUrl: fallbackUrl,
            message: `Please complete ${platform} authentication in the new window`,
          });
          return;
        }

        const connectData = await connectResponse.json();
        console.log("Platform connect response:", connectData);
        
        // Return the OAuth URL for the frontend to redirect to
        res.json({
          success: true,
          authUrl: connectData.url || `https://app.ayrshare.com/connect/${platform}?profileKey=${profileKey}`,
          message: `Please complete ${platform} authentication in the new window`,
        });
      } catch (error) {
        console.error("Error getting connect URL:", error);
        // Fallback URL
        const fallbackUrl = `https://app.ayrshare.com/connect/${platform}?profileKey=${profileKey}`;
        res.json({
          success: true,
          authUrl: fallbackUrl,
          message: `Please complete ${platform} authentication in the new window`,
        });
      }
      */
    } catch (error) {
      console.error("Connect account error:", error);
      res.status(500).json({ message: "Failed to connect social account" });
    }
  });

  app.patch("/api/social-accounts/:id", async (req, res) => {
    try {
      const accountId = parseInt(req.params.id);
      const updates = req.body;
      
      const updatedAccount = await storage.updateSocialAccount(accountId, updates);
      
      if (!updatedAccount) {
        return res.status(404).json({ message: "Social account not found" });
      }
      
      res.json(updatedAccount);
    } catch (error) {
      console.error("Update account error:", error);
      res.status(500).json({ message: "Failed to update social account" });
    }
  });

  app.delete("/api/social-accounts/:platform", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const platform = req.params.platform;
      
      console.log(`=== DISCONNECT ${platform.toUpperCase()} ACCOUNT ===`);
      
      const user = await storage.getUser(userId);
      if (!user?.ayrshareProfileKey) {
        return res.status(400).json({ message: "User profile not found" });
      }

      // Call Ayrshare to disconnect the platform
      try {
        const disconnectResponse = await ayrshareRequest("/profiles/delete-social", "DELETE", { 
          platform: platform 
        }, user.ayrshareProfileKey);
        
        if (disconnectResponse.status === "success") {
          console.log(`${platform} account disconnected successfully`);
          res.json({ 
            success: true, 
            message: `${platform} account disconnected successfully` 
          });
        } else {
          console.error(`Failed to disconnect ${platform}:`, disconnectResponse);
          res.status(500).json({ message: `Failed to disconnect ${platform} account` });
        }
      } catch (ayrshareError) {
        console.error(`Ayrshare disconnect error for ${platform}:`, ayrshareError);
        res.status(500).json({ message: `Failed to disconnect ${platform} account` });
      }
    } catch (error) {
      console.error("Disconnect account error:", error);
      res.status(500).json({ message: "Failed to disconnect social account" });
    }
  });

  // Media upload endpoint
  app.post("/api/upload", async (req, res) => {
    try {
      // In a real implementation, you would handle file upload here
      // For now, return a mock URL
      const mockUrl = `https://example.com/media/${Date.now()}`;
      res.json({ url: mockUrl });
    } catch (error) {
      res.status(500).json({ message: "Failed to upload media" });
    }
  });

  // Analytics endpoints
  app.get("/api/analytics/fetch", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const user = await storage.getUser(userId);
      
      if (!user?.ayrshareProfileKey) {
        return res.status(400).json({ message: "User profile key not found. Please connect your social accounts first." });
      }

      // Fetch analytics from Ayrshare
      const analyticsResponse = await ayrshareRequest("/analytics", "GET", undefined, user.ayrshareProfileKey);
      
      if (analyticsResponse.status !== "success") {
        return res.status(400).json({ message: "Failed to fetch analytics from Ayrshare" });
      }

      let processedPlatforms = 0;
      const results = [];

      // Process each platform's analytics
      for (const [platform, data] of Object.entries(analyticsResponse)) {
        if (platform === "status") continue;
        
        const platformData = data as any;
        const analytics = platformData.analytics;
        
        if (!analytics) continue;

        try {
          // Store platform analytics
          const platformAnalyticsData = {
            userId,
            platform,
            followersCount: analytics.followersCount || analytics.followerCount || analytics.subscriberCount || null,
            followingCount: analytics.followingCount || null,
            postsCount: analytics.postsCount || analytics.videoCount || null,
            likesCount: analytics.likes || analytics.likeCountTotal || null,
            commentsCount: analytics.comments || analytics.commentCountTotal || null,
            sharesCount: analytics.shares || null,
            viewsCount: analytics.views || analytics.viewCount || null,
            impressionsCount: analytics.impressions || null,
            displayName: analytics.displayName || analytics.title || null,
            username: analytics.username || analytics.url || null,
            bio: analytics.bio || analytics.description || null,
            isVerified: analytics.isVerified || false,
            isBusinessAccount: analytics.isBusinessAccount || false,
            lastUpdated: platformData.lastUpdated ? new Date(platformData.lastUpdated) : null,
            nextUpdate: platformData.nextUpdate ? new Date(platformData.nextUpdate) : null,
            rawData: analytics,
          };

          await storage.upsertPlatformAnalytics(platformAnalyticsData);

          // Process audience demographics if available
          if (analytics.audienceAges || analytics.audienceGenders || analytics.audienceCountries) {
            // Age demographics
            if (analytics.audienceAges) {
              for (const ageData of analytics.audienceAges) {
                await storage.upsertAudienceDemographics({
                  userId,
                  platform,
                  ageRange: ageData.age,
                  percentage: ageData.percentage,
                });
              }
            }

            // Gender demographics
            if (analytics.audienceGenders) {
              for (const genderData of analytics.audienceGenders) {
                await storage.upsertAudienceDemographics({
                  userId,
                  platform,
                  gender: genderData.gender,
                  percentage: genderData.percentage,
                });
              }
            }

            // Country demographics
            if (analytics.audienceCountries) {
              for (const countryData of analytics.audienceCountries) {
                await storage.upsertAudienceDemographics({
                  userId,
                  platform,
                  country: countryData.country,
                  percentage: countryData.percentage,
                });
              }
            }
          }

          // Process business analytics if available
          if (analytics.websiteClicks || analytics.callClicks || analytics.directionRequests) {
            await storage.upsertBusinessAnalytics({
              userId,
              platform,
              websiteClicks: analytics.websiteClicks || null,
              callClicks: analytics.callClicks || null,
              directionRequests: analytics.directionRequests || null,
              bookings: analytics.bookings || null,
              foodOrders: analytics.foodOrders || null,
              desktopSearchImpressions: analytics.desktopSearchImpressions || null,
              desktopMapsImpressions: analytics.desktopMapsImpressions || null,
              mobileSearchImpressions: analytics.mobileSearchImpressions || null,
              mobileMapsImpressions: analytics.mobileMapsImpressions || null,
              conversations: analytics.conversations || null,
              unreadMessages: analytics.unreadMessages || null,
              rawData: analytics,
            });
          }

          processedPlatforms++;
          results.push({ platform, status: "success" });
        } catch (error) {
          console.error(`Error processing analytics for ${platform}:`, error);
          results.push({ platform, status: "error", error: error instanceof Error ? error.message : "Unknown error" });
        }
      }

      res.json({
        status: "success",
        message: `Analytics fetched and processed for ${processedPlatforms} platforms`,
        platforms: results,
      });
    } catch (error) {
      console.error("Fetch analytics error:", error);
      res.status(500).json({ message: "Failed to fetch analytics data" });
    }
  });

  app.get("/api/analytics/platform", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const { platform } = req.query;

      const analytics = await storage.getPlatformAnalytics(userId, platform as string);
      res.json(analytics);
    } catch (error) {
      console.error("Get platform analytics error:", error);
      res.status(500).json({ message: "Failed to fetch platform analytics" });
    }
  });

  app.get("/api/analytics/audience", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const { platform } = req.query;

      const demographics = await storage.getAudienceDemographics(userId, platform as string);
      
      // Group by type for easier frontend consumption
      const grouped = {
        ages: demographics.filter(d => d.ageRange),
        genders: demographics.filter(d => d.gender),
        countries: demographics.filter(d => d.country),
      };

      res.json(grouped);
    } catch (error) {
      console.error("Get audience demographics error:", error);
      res.status(500).json({ message: "Failed to fetch audience demographics" });
    }
  });

  app.get("/api/analytics/business", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const { platform } = req.query;

      const analytics = await storage.getBusinessAnalytics(userId, platform as string);
      res.json(analytics);
    } catch (error) {
      console.error("Get business analytics error:", error);
      res.status(500).json({ message: "Failed to fetch business analytics" });
    }
  });

  app.get("/api/analytics/overview", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;

      // Get analytics for all platforms
      const platformAnalytics = await storage.getPlatformAnalytics(userId);
      
      // Calculate totals
      const totals = platformAnalytics.reduce((acc, platform) => {
        return {
          totalFollowers: acc.totalFollowers + (platform.followersCount || 0),
          totalPosts: acc.totalPosts + (platform.postsCount || 0),
          totalLikes: acc.totalLikes + (platform.likesCount || 0),
          totalComments: acc.totalComments + (platform.commentsCount || 0),
          totalViews: acc.totalViews + (platform.viewsCount || 0),
        };
      }, {
        totalFollowers: 0,
        totalPosts: 0,
        totalLikes: 0,
        totalComments: 0,
        totalViews: 0,
      });

      res.json({
        ...totals,
        connectedPlatforms: platformAnalytics.length,
        platformBreakdown: platformAnalytics.map(p => ({
          platform: p.platform,
          followers: p.followersCount,
          posts: p.postsCount,
          engagement: (p.likesCount || 0) + (p.commentsCount || 0),
          lastUpdated: p.lastUpdated,
        })),
      });
    } catch (error) {
      console.error("Get analytics overview error:", error);
      res.status(500).json({ message: "Failed to fetch analytics overview" });
    }
  });

  // Get statistics from Ayrshare analytics/social endpoint
  app.post("/api/analytics/statistics", isAuthenticated, async (req: any, res) => {
    console.log('=== ANALYTICS STATISTICS ENDPOINT CALLED ===');
    try {
      const userId = req.user.claims.sub;
      console.log('User ID:', userId);

      // Get user profile key
      const user = await storage.getUser(userId);
      if (!user?.ayrshareProfileKey) {
        return res.status(400).json({ 
          message: "User profile key not found. Please connect your social accounts first." 
        });
      }

      // Get connected social accounts to determine which platforms to query
      const socialAccounts = await storage.getSocialAccounts(userId);
      const connectedPlatforms = socialAccounts
        .filter(account => account.isConnected)
        .map(account => {
          // Map platform names to Ayrshare platform names
          const platformMap: Record<string, string> = {
            'facebook': 'facebook',
            'instagram': 'instagram', 
            'twitter': 'twitter',
            'linkedin': 'linkedin',
            'tiktok': 'tiktok',
            'youtube': 'youtube',
            'bluesky': 'bluesky',
            'pinterest': 'pinterest',
            'snapchat': 'snapchat',
            'threads': 'threads',
            'reddit': 'reddit'
          };
          return platformMap[account.platform.toLowerCase()] || account.platform.toLowerCase();
        })
        .filter(platform => platform); // Remove any unmapped platforms

      if (connectedPlatforms.length === 0) {
        return res.status(400).json({ 
          message: "No connected platforms found. Please connect social accounts first." 
        });
      }

      console.log('Connected platforms:', connectedPlatforms);

      // Call Ayrshare analytics/social endpoint
      const analyticsData = {
        platforms: connectedPlatforms
      };

      console.log('Making request to Ayrshare /api/analytics/social...');
      console.log('Request body:', analyticsData);
      console.log('Profile Key:', user.ayrshareProfileKey);

      const response = await ayrshareRequest('/api/analytics/social', 'POST', analyticsData, user.ayrshareProfileKey);
      console.log('Ayrshare Analytics Response:', response);

      if (response && response.status === 'success') {
        // Store the analytics data in our database
        let processedPlatforms = 0;
        const results = [];

        console.log('Storing analytics data for platforms...');

        // Process each platform's analytics
        for (const [platform, data] of Object.entries(response)) {
          if (platform === "status") continue;
          
          const platformData = data as any;
          const analytics = platformData.analytics;
          
          if (!analytics) continue;

          try {
            // Store platform analytics
            const platformAnalyticsData = {
              userId,
              platform,
              followersCount: analytics.followersCount || analytics.followerCount || analytics.subscriberCount || analytics.fanCount || null,
              followingCount: analytics.followingCount || null,
              postsCount: analytics.postsCount || analytics.videoCount || analytics.videoCountTotal || null,
              likesCount: analytics.likes || analytics.likeCountTotal || analytics.likeCount || null,
              commentsCount: analytics.comments || analytics.commentCountTotal || null,
              sharesCount: analytics.shares || analytics.shareCountTotal || null,
              viewsCount: analytics.views || analytics.viewCount || analytics.viewCountTotal || null,
              impressionsCount: analytics.impressions || analytics.pageImpressions || analytics.pageImpressionsUnique || null,
              displayName: analytics.displayName || analytics.title || analytics.name || null,
              username: analytics.username || analytics.handle || null,
              bio: analytics.bio || analytics.description || null,
              isVerified: analytics.isVerified || analytics.verified || false,
              isBusinessAccount: analytics.isBusinessAccount || false,
              lastUpdated: platformData.lastUpdated ? new Date(platformData.lastUpdated) : new Date(),
              nextUpdate: platformData.nextUpdate ? new Date(platformData.nextUpdate) : null,
              rawData: analytics,
            };

            console.log(`Storing analytics for ${platform}:`, {
              followers: platformAnalyticsData.followersCount,
              posts: platformAnalyticsData.postsCount,
              likes: platformAnalyticsData.likesCount
            });

            await storage.upsertPlatformAnalytics(platformAnalyticsData);

            // Process audience demographics if available
            if (analytics.audienceAges || analytics.audienceGenders || analytics.audienceCountries) {
              // Age demographics
              if (analytics.audienceAges && Array.isArray(analytics.audienceAges)) {
                for (const ageData of analytics.audienceAges) {
                  await storage.upsertAudienceDemographics({
                    userId,
                    platform,
                    ageRange: ageData.age || ageData.range,
                    percentage: ageData.percentage || ageData.value,
                  });
                }
              }

              // Gender demographics
              if (analytics.audienceGenders && Array.isArray(analytics.audienceGenders)) {
                for (const genderData of analytics.audienceGenders) {
                  await storage.upsertAudienceDemographics({
                    userId,
                    platform,
                    gender: genderData.gender || genderData.type,
                    percentage: genderData.percentage || genderData.value,
                  });
                }
              }

              // Country demographics
              if (analytics.audienceCountries && Array.isArray(analytics.audienceCountries)) {
                for (const countryData of analytics.audienceCountries) {
                  await storage.upsertAudienceDemographics({
                    userId,
                    platform,
                    country: countryData.country || countryData.name,
                    percentage: countryData.percentage || countryData.value,
                  });
                }
              }
            }

            // Process business analytics if available (for platforms like Facebook, Instagram, etc.)
            if (analytics.websiteClicks || analytics.callClicks || analytics.directionRequests || 
                analytics.bioLinkClicks || analytics.emailClicks || analytics.phoneNumberClicks) {
              await storage.upsertBusinessAnalytics({
                userId,
                platform,
                websiteClicks: analytics.websiteClicks || null,
                callClicks: analytics.callClicks || null,
                directionRequests: analytics.directionRequests || null,
                bookings: analytics.bookings || null,
                foodOrders: analytics.foodOrders || null,
                desktopSearchImpressions: analytics.desktopSearchImpressions || null,
                desktopMapsImpressions: analytics.desktopMapsImpressions || null,
                mobileSearchImpressions: analytics.mobileSearchImpressions || null,
                mobileMapsImpressions: analytics.mobileMapsImpressions || null,
                conversations: analytics.conversations || null,
                unreadMessages: analytics.unreadMessages || null,
                bioLinkClicks: analytics.bioLinkClicks || null,
                emailClicks: analytics.emailClicks || null,
                phoneNumberClicks: analytics.phoneNumberClicks || null,
                rawData: analytics,
              });
            }

            processedPlatforms++;
            results.push({ platform, status: "success" });
          } catch (error) {
            console.error(`Error processing analytics for ${platform}:`, error);
            results.push({ platform, status: "error", error: error instanceof Error ? error.message : "Unknown error" });
          }
        }

        console.log(`Successfully processed analytics for ${processedPlatforms} platforms`);

        res.json({
          status: "success",
          message: `Analytics fetched and stored for ${processedPlatforms} platforms`,
          platforms: results,
          data: response // Include original response for debugging
        });
      } else {
        console.error('Ayrshare analytics error:', response);
        res.status(400).json({ 
          message: "Failed to fetch analytics from Ayrshare", 
          error: response 
        });
      }
    } catch (error) {
      console.error("Analytics statistics error:", error);
      res.status(500).json({ 
        message: "Failed to fetch analytics statistics",
        error: error instanceof Error ? error.message : "Unknown error"
      });
    }
    console.log('=== END ANALYTICS STATISTICS ENDPOINT ===');
  });

  // Post History endpoints
  app.get('/api/post-history', isAuthenticated, async (req: any, res) => {
    console.log('=== POST HISTORY ENDPOINT ===');
    try {
      const userId = req.user.claims.sub;
      const { limit, offset, status } = req.query;
      
      console.log(`User ID: ${userId}`);
      
      const posts = await storage.getPostHistory(userId, {
        limit: limit ? parseInt(limit) : 50,
        offset: offset ? parseInt(offset) : 0,
        status: status || undefined
      });
      
      console.log(`Found ${posts.length} post history records`);
      res.json(posts);
    } catch (error) {
      console.error("Post history error:", error);
      res.status(500).json({ 
        message: "Failed to fetch post history",
        error: error instanceof Error ? error.message : "Unknown error"
      });
    }
    console.log('=== END POST HISTORY ENDPOINT ===');
  });

  app.post('/api/post-history/sync', isAuthenticated, async (req: any, res) => {
    console.log('=== SYNC POST HISTORY ENDPOINT ===');
    try {
      const userId = req.user.claims.sub;
      const user = await storage.getUser(userId);
      
      if (!user?.ayrshareProfileKey) {
        return res.status(400).json({ message: "Ayrshare profile not found" });
      }

      console.log(`Syncing post history for user: ${userId}`);
      console.log(`Using profile key: ${user.ayrshareProfileKey}`);
      console.log(`API Key available: ${!!process.env.AYRSHARE_API_KEY}`);
      
      // Fetch history from Ayrshare with date range and limit
      const startDate = new Date();
      startDate.setMonth(startDate.getMonth() - 3); // Get last 3 months
      const endDate = new Date();
      
      const historyEndpoint = `history?startDate=${startDate.toISOString()}&endDate=${endDate.toISOString()}&limit=100`;
      console.log(`Fetching history from endpoint: ${historyEndpoint}`);
      
      const historyResponse = await ayrshareRequest(
        historyEndpoint,
        "GET",
        undefined,
        user.ayrshareProfileKey
      );

      console.log('Full Ayrshare history response:', JSON.stringify(historyResponse, null, 2));

      if (historyResponse.history && Array.isArray(historyResponse.history)) {
        console.log(`Fetched ${historyResponse.history.length} history records from Ayrshare`);
        
        // Sync to database
        await storage.syncPostHistoryFromAyrshare(userId, historyResponse.history);
        
        res.json({ 
          message: "Post history synced successfully",
          count: historyResponse.history.length
        });
      } else {
        console.error('Ayrshare history error:', historyResponse);
        res.status(400).json({ 
          message: "Failed to fetch history from Ayrshare", 
          error: historyResponse 
        });
      }
    } catch (error) {
      console.error("Sync post history error:", error);
      res.status(500).json({ 
        message: "Failed to sync post history",
        error: error instanceof Error ? error.message : "Unknown error"
      });
    }
    console.log('=== END SYNC POST HISTORY ENDPOINT ===');
  });

  const httpServer = createServer(app);
  return httpServer;
}
