declare module '@supabase/ssr' {
  export function createServerClient(
    supabaseUrl: string,
    supabaseKey: string,
    options: {
      cookies: {
        getAll: () => Promise<{ name: string; value: string }[] | null>;
        setAll: (cookies: { name: string; value: string }[]) => void;
      };
    }
  ): any;
}

declare module '@/types/supabase' {
  export interface Database {
    public: {
      Tables: {
        expenses: {
          Row: {
            id: string;
            vendor: string | null;
            expense_date: string | null;
            total_amount: number | string | null;
            currency: string | null;
            category: string | null;
            items: unknown;
            confidence: unknown;
            receipt_image_path: string | null;
            raw_notes: string | null;
            created_at: string;
            user_id: string;
          };
          Insert: {
            id?: string;
            vendor?: string | null;
            expense_date?: string | null;
            total_amount?: number | string | null;
            currency?: string | null;
            category?: string | null;
            items?: unknown;
            confidence?: unknown;
            receipt_image_path?: string | null;
            raw_notes?: string | null;
            created_at?: string;
            user_id?: string;
          };
          Update: {
            id?: string;
            vendor?: string | null;
            expense_date?: string | null;
            total_amount?: number | string | null;
            currency?: string | null;
            category?: string | null;
            items?: unknown;
            confidence?: unknown;
            receipt_image_path?: string | null;
            raw_notes?: string | null;
            created_at?: string;
            user_id?: string;
          };
        };
        vendor_memory: {
          Row: {
            id: string;
            user_id: string;
            vendor_name: string;
            typical_category: string | null;
            average_amount: number | string | null;
            amount_history: unknown;
            last_seen: string | null;
          };
          Insert: {
            id?: string;
            user_id: string;
            vendor_name: string;
            typical_category?: string | null;
            average_amount?: number | string | null;
            amount_history?: unknown;
            last_seen?: string | null;
          };
          Update: {
            id?: string;
            user_id?: string;
            vendor_name?: string | null;
            typical_category?: string | null;
            average_amount?: number | string | null;
            amount_history?: unknown;
            last_seen?: string | null;
          };
        };
      };
      View: {};
      Function: {
        get_current_user: {
          Args: {};
          Returns: {
            user: {
              id: string;
              email: string | null;
              app_metadata: {
                provider: string | null;
                providers: Array<{ scheme: string | null }> | null;
              };
              user_metadata: {
                provider: string | null;
                providers: Array<{ scheme: string | null }> | null;
              };
              phone: string | null;
              encrypted_password: string | null;
              updated_at: string;
              created_at: string;
            };
          };
        };
      };
    };
    schema: string[];
  }
}