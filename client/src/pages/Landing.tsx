import { Button } from "@/components/ui/button";
import { Share2, Calendar, MessageCircle, BarChart3 } from "lucide-react";

export default function Landing() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
      <div className="max-w-4xl mx-auto text-center">
        <div className="mb-8">
          <h1 className="text-5xl font-bold text-gray-900 mb-4">
            SocialFlow
          </h1>
          <p className="text-xl text-gray-600 mb-8">
            Manage all your social media accounts from one powerful dashboard
          </p>
          
          <Button 
            size="lg"
            onClick={() => window.location.href = '/api/login'}
            className="bg-indigo-600 hover:bg-indigo-700 text-white px-8 py-3 text-lg"
          >
            Start Free Trial
          </Button>
        </div>

        {/* Pricing Section */}
        <div className="mt-24">
          <div className="text-center mb-16">
            <h2 className="text-3xl font-bold text-gray-900 mb-4">Choose Your Plan</h2>
            <p className="text-lg text-gray-600">Start free, upgrade as you grow</p>
          </div>

          <div className="grid md:grid-cols-3 gap-8 max-w-5xl mx-auto">
            {/* Starter Plan */}
            <div className="relative border-2 border-gray-200 hover:border-blue-300 transition-colors bg-white p-6 rounded-lg shadow-lg">
              <div className="text-center pb-8">
                <h3 className="text-xl font-bold text-gray-900 mb-2">Starter</h3>
                <p className="text-gray-600 mb-4">Perfect for getting started</p>
                <div className="mt-4">
                  <span className="text-4xl font-bold text-gray-900">Free</span>
                </div>
              </div>
              <div className="space-y-4">
                <ul className="space-y-3 text-sm">
                  <li className="flex items-center">
                    <span className="text-green-500 mr-2">✓</span>
                    Connect up to 3 social accounts
                  </li>
                  <li className="flex items-center">
                    <span className="text-green-500 mr-2">✓</span>
                    10 posts per month
                  </li>
                  <li className="flex items-center">
                    <span className="text-green-500 mr-2">✓</span>
                    Basic analytics
                  </li>
                  <li className="flex items-center">
                    <span className="text-green-500 mr-2">✓</span>
                    Email support
                  </li>
                </ul>
                <button 
                  onClick={() => window.location.href = '/api/login'}
                  className="w-full mt-6 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 transition-colors"
                >
                  Get Started Free
                </button>
              </div>
            </div>

            {/* Professional Plan */}
            <div className="relative border-2 border-blue-500 hover:border-blue-600 transition-colors shadow-lg bg-white p-6 rounded-lg">
              <div className="absolute -top-3 left-1/2 transform -translate-x-1/2">
                <span className="bg-blue-500 text-white px-4 py-1 rounded-full text-sm font-medium">
                  Most Popular
                </span>
              </div>
              <div className="text-center pb-8">
                <h3 className="text-xl font-bold text-gray-900 mb-2">Professional</h3>
                <p className="text-gray-600 mb-4">For growing businesses</p>
                <div className="mt-4">
                  <span className="text-4xl font-bold text-gray-900">$29</span>
                  <span className="text-gray-600">/month</span>
                </div>
              </div>
              <div className="space-y-4">
                <ul className="space-y-3 text-sm">
                  <li className="flex items-center">
                    <span className="text-green-500 mr-2">✓</span>
                    Connect up to 10 social accounts
                  </li>
                  <li className="flex items-center">
                    <span className="text-green-500 mr-2">✓</span>
                    Unlimited posts
                  </li>
                  <li className="flex items-center">
                    <span className="text-green-500 mr-2">✓</span>
                    Advanced analytics & reporting
                  </li>
                  <li className="flex items-center">
                    <span className="text-green-500 mr-2">✓</span>
                    Team collaboration (3 users)
                  </li>
                  <li className="flex items-center">
                    <span className="text-green-500 mr-2">✓</span>
                    Priority email & chat support
                  </li>
                  <li className="flex items-center">
                    <span className="text-green-500 mr-2">✓</span>
                    Content scheduling calendar
                  </li>
                </ul>
                <button 
                  onClick={() => window.location.href = '/api/login'}
                  className="w-full mt-6 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
                >
                  Start 14-Day Trial
                </button>
              </div>
            </div>

            {/* Enterprise Plan */}
            <div className="relative border-2 border-gray-200 hover:border-purple-300 transition-colors bg-white p-6 rounded-lg shadow-lg">
              <div className="text-center pb-8">
                <h3 className="text-xl font-bold text-gray-900 mb-2">Enterprise</h3>
                <p className="text-gray-600 mb-4">For large organizations</p>
                <div className="mt-4">
                  <span className="text-4xl font-bold text-gray-900">$99</span>
                  <span className="text-gray-600">/month</span>
                </div>
              </div>
              <div className="space-y-4">
                <ul className="space-y-3 text-sm">
                  <li className="flex items-center">
                    <span className="text-green-500 mr-2">✓</span>
                    Unlimited social accounts
                  </li>
                  <li className="flex items-center">
                    <span className="text-green-500 mr-2">✓</span>
                    Unlimited posts & scheduling
                  </li>
                  <li className="flex items-center">
                    <span className="text-green-500 mr-2">✓</span>
                    Custom analytics & white-label reports
                  </li>
                  <li className="flex items-center">
                    <span className="text-green-500 mr-2">✓</span>
                    Unlimited team members
                  </li>
                  <li className="flex items-center">
                    <span className="text-green-500 mr-2">✓</span>
                    Dedicated account manager
                  </li>
                  <li className="flex items-center">
                    <span className="text-green-500 mr-2">✓</span>
                    API access & custom integrations
                  </li>
                </ul>
                <button 
                  onClick={() => window.location.href = '/api/login'}
                  className="w-full mt-6 px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors"
                >
                  Contact Sales
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Features Section */}
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 mt-24">
          <div className="bg-white p-6 rounded-lg shadow-lg">
            <Share2 className="h-10 w-10 text-indigo-600 mx-auto mb-4" />
            <h3 className="text-lg font-semibold text-center mb-2">Multi-Platform Publishing</h3>
            <p className="text-gray-600 text-center">
              Post to 13+ social platforms including Facebook, Instagram, Twitter, and LinkedIn simultaneously
            </p>
          </div>

          <div className="bg-white p-6 rounded-lg shadow-lg">
            <Calendar className="h-10 w-10 text-indigo-600 mx-auto mb-4" />
            <h3 className="text-lg font-semibold text-center mb-2">Smart Scheduling</h3>
            <p className="text-gray-600 text-center">
              Schedule your content in advance with our intuitive calendar interface
            </p>
          </div>

          <div className="bg-white p-6 rounded-lg shadow-lg">
            <MessageCircle className="h-10 w-10 text-indigo-600 mx-auto mb-4" />
            <h3 className="text-lg font-semibold text-center mb-2">Unified Inbox</h3>
            <p className="text-gray-600 text-center">
              Manage all comments and messages from different platforms in one place
            </p>
          </div>

          <div className="bg-white p-6 rounded-lg shadow-lg">
            <BarChart3 className="h-10 w-10 text-indigo-600 mx-auto mb-4" />
            <h3 className="text-lg font-semibold text-center mb-2">Analytics Dashboard</h3>
            <p className="text-gray-600 text-center">
              Track engagement, reach, and performance across all your social accounts
            </p>
          </div>
        </div>

        <div className="mt-12 text-gray-500">
          <p>No credit card required • Connect unlimited accounts • Cancel anytime</p>
        </div>
      </div>
    </div>
  );
}