import { NextRequest, NextResponse } from "next/server";
import { createLead, getAllUsers, getNextBranchUserRoundRobin } from "@/lib/db";
import { AdminSettingsModel, LeadModel } from "@/lib/models";
import { dbConnect } from "@/lib/mongoose";

// ── GET: Webhook Verification Endpoint for Meta ──────────────────────────────
// When you click "Verify and save" in Meta for Developers, Meta sends a GET request
// with hub.mode, hub.verify_token, and hub.challenge.
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const expectedToken = process.env.META_VERIFY_TOKEN || "fx_meta_leads_token_2026";

  if (mode === "subscribe" && token === expectedToken) {
    console.log("Meta Webhook verified successfully!");
    return new NextResponse(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }

  return NextResponse.json({ error: "Invalid verification token" }, { status: 403 });
}

// ── Helper to extract values from Meta field_data ────────────────────────────
function extractMetaField(fieldData: Array<{ name: string; values: string[] }>, keys: string[]): string {
  if (!Array.isArray(fieldData)) return "";
  for (const field of fieldData) {
    const normName = field.name.toLowerCase().replace(/[\s_-]+/g, "");
    for (const key of keys) {
      if (normName === key.toLowerCase().replace(/[\s_-]+/g, "") && field.values?.[0]) {
        return String(field.values[0]).trim();
      }
    }
  }
  return "";
}

// ── POST: Receive Real-Time Lead from Meta Lead Ads ─────────────────────────
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || body.object !== "page") {
      return NextResponse.json({ error: "Invalid event object" }, { status: 400 });
    }

    await dbConnect();
    const adminSettings = await AdminSettingsModel.findOne({ id: "admin_settings" }).lean();

    const pageAccessToken =
      process.env.META_PAGE_ACCESS_TOKEN ||
      process.env.FACEBOOK_PAGE_ACCESS_TOKEN ||
      (adminSettings as any)?.metaPageAccessToken ||
      "";

    const entries = Array.isArray(body.entry) ? body.entry : [];
    const results = [];

    for (const entry of entries) {
      const changes = Array.isArray(entry.changes) ? entry.changes : [];

      for (const change of changes) {
        if (change.field !== "leadgen") continue;

        const leadgenId = change.value?.leadgen_id;
        const formId = change.value?.form_id;
        const pageId = change.value?.page_id || entry.id;

        if (!leadgenId) continue;

        let leadName = "Meta Lead";
        let leadPhone = "";
        let leadEmail = "";
        let leadCity = "";
        let leadPlatform = "Facebook";
        let apiError = "";
        const extraFormFields: string[] = [];

        let campaignName = change.value?.campaign_name || "";
        let adsetName = change.value?.adset_name || "";
        let adName = change.value?.ad_name || "";
        const webhookAdId = change.value?.ad_id;
        const webhookAdsetId = change.value?.adgroup_id || change.value?.adset_id;

        // 1. If we have a Page Access Token, fetch lead details from Meta Graph API
        if (pageAccessToken) {
          try {
            const graphRes = await fetch(
              `https://graph.facebook.com/v21.0/${leadgenId}?fields=id,created_time,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,form_id,field_data&access_token=${pageAccessToken}`
            );
            const leadData = await graphRes.json().catch(() => null);

            if (graphRes.ok && leadData) {
              campaignName = leadData.campaign_name || campaignName || "";
              adsetName = leadData.adset_name || adsetName || "";
              adName = leadData.ad_name || adName || "";

              // If campaign name is not populated directly on leadgen, fetch via campaign_id
              if (!campaignName && leadData.campaign_id) {
                try {
                  const campRes = await fetch(
                    `https://graph.facebook.com/v21.0/${leadData.campaign_id}?fields=name&access_token=${pageAccessToken}`
                  );
                  const campData = await campRes.json().catch(() => null);
                  if (campData?.name) campaignName = campData.name;
                } catch {}
              }

              // If adset name is not populated directly on leadgen, fetch via adset_id
              const resolvedAdsetId = leadData.adset_id || webhookAdsetId;
              if (!adsetName && resolvedAdsetId) {
                try {
                  const adsetRes = await fetch(
                    `https://graph.facebook.com/v21.0/${resolvedAdsetId}?fields=name&access_token=${pageAccessToken}`
                  );
                  const adsetData = await adsetRes.json().catch(() => null);
                  if (adsetData?.name) adsetName = adsetData.name;
                } catch {}
              }

              // If ad name is not populated directly on leadgen, fetch via ad_id
              const resolvedAdId = leadData.ad_id || webhookAdId;
              if (!adName && resolvedAdId) {
                try {
                  const adRes = await fetch(
                    `https://graph.facebook.com/v21.0/${resolvedAdId}?fields=name&access_token=${pageAccessToken}`
                  );
                  const adData = await adRes.json().catch(() => null);
                  if (adData?.name) adName = adData.name;
                } catch {}
              }

              const fieldData: Array<{ name: string; values: string[] }> = Array.isArray(leadData.field_data)
                ? leadData.field_data
                : [];

              const extractedName = extractMetaField(fieldData, [
                "full_name",
                "name",
                "first_name",
                "customer_name",
                "your_name",
              ]);
              const extractedPhone = extractMetaField(fieldData, [
                "phone_number",
                "whatsapp_number",
                "phone",
                "mobile_number",
                "contact_number",
                "mobile",
              ]);
              const extractedEmail = extractMetaField(fieldData, [
                "email",
                "email_address",
              ]);
              const extractedCity = extractMetaField(fieldData, [
                "city",
                "location",
                "current_city",
              ]);
              const extractedPlatform = extractMetaField(fieldData, [
                "platform",
                "source",
              ]);

              if (extractedName) leadName = extractedName;
              if (extractedPhone) leadPhone = extractedPhone;
              if (extractedEmail) leadEmail = extractedEmail;
              if (extractedCity) leadCity = extractedCity;
              if (extractedPlatform) {
                leadPlatform =
                  extractedPlatform.toLowerCase().includes("ig") ||
                  extractedPlatform.toLowerCase().includes("instagram")
                    ? "Instagram"
                    : "Facebook";
              }

              // Collect any custom questions from the lead form (destinations, travel dates, budget, etc.)
              for (const field of fieldData) {
                const normName = field.name?.toLowerCase().replace(/[\s_-]+/g, "");
                const isStandardField = [
                  "fullname",
                  "name",
                  "firstname",
                  "customername",
                  "yourname",
                  "phonenumber",
                  "whatsappnumber",
                  "phone",
                  "mobilenumber",
                  "contactnumber",
                  "mobile",
                  "email",
                  "emailaddress",
                  "platform",
                  "source",
                  "city",
                  "location",
                  "currentcity",
                  "inboxurl",
                  "inboxlink",
                  "inbox",
                  "fbinbox",
                  "threadurl",
                  "threadlink",
                ].includes(normName);

                if (normName.includes("inbox") || normName.includes("thread")) {
                  continue;
                }

                if (!isStandardField && Array.isArray(field.values) && field.values.length > 0) {
                  const valStr = field.values.join(", ");
                  const valLower = valStr.toLowerCase();
                  if (
                    valLower.includes("business.facebook.com") ||
                    valLower.includes("facebook.com/latest") ||
                    valLower.includes("nav_ref=thread_view")
                  ) {
                    continue;
                  }

                  const cleanName = field.name.replace(/_/g, " ").replace(/[?:]+$/, "").trim();
                  const qFormatted = cleanName ? cleanName.charAt(0).toUpperCase() + cleanName.slice(1) : cleanName;
                  const cleanVal = valStr.replace(/_/g, " ").trim();
                  extraFormFields.push(`${qFormatted}?: ${cleanVal}`);
                }
              }
            } else {
              apiError = leadData?.error?.message || `HTTP ${graphRes.status}`;
              console.error(`[Meta Webhook] Meta Graph API returned error for leadgen ${leadgenId}:`, apiError);
            }
          } catch (err: any) {
            apiError = err?.message || "Failed to query Meta Graph API";
            console.error("[Meta Webhook] Network exception querying Meta Graph API:", err);
          }
        } else {
          apiError = "META_PAGE_ACCESS_TOKEN is missing on server";
          console.warn("[Meta Webhook] No page access token available to query lead details.");
        }

        // Clean phone number
        const rawPhone = leadPhone;
        const digits = rawPhone.replace(/\D/g, "");
        let cleanPhone = digits;
        if (digits.length === 12 && digits.startsWith("91")) cleanPhone = digits.slice(2);
        else if (digits.length === 11 && digits.startsWith("0")) cleanPhone = digits.slice(1);
        else if (digits.length > 10) cleanPhone = digits.slice(-10);

        // Check for duplicate lead in active CRM
        if (cleanPhone && cleanPhone.length >= 7) {
          const existing = await LeadModel.findOne({
            deletedAt: null,
            phone: { $regex: cleanPhone },
          });
          if (existing) {
            console.log(`Duplicate lead skipped: ${leadName} (${cleanPhone})`);
            results.push({ status: "skipped_duplicate", leadgenId });
            continue;
          }
        }

        // ── Executive Campaign Assignment ────────────────────────────────────
        // Ad Campaigns: "Delhi NCR leads" and "Kolkata" (each has Domestic & International sub-campaigns)
        // Rule: Leads from Delhi NCR campaign / location -> Delhi NCR Branch (Sheeba Birla & team)
        // Rule: Leads from Kolkata campaign / location -> Kolkata Branch (Mouparna Banerjee & team)
        // Sub-campaign ("Domestic" vs "International") dictates the service type, NOT the branch.
        const lowerCampaign = (campaignName || "").toLowerCase().trim();
        const lowerAdset = (adsetName || "").toLowerCase().trim();
        const lowerAd = (adName || "").toLowerCase().trim();
        const lowerCity = (leadCity || "").toLowerCase().trim();
        const lowerForm = extraFormFields.join(" ").toLowerCase();

        // Helper functions to check regional keywords
        const matchesDelhi = (text: string) =>
          /\b(delhi|ncr|gurgaon|gurugram|noida|faridabad|ghaziabad|haryana|new delhi)\b/i.test(text) ||
          text.includes("delhi") ||
          text.includes("ncr") ||
          text.includes("gurgaon") ||
          text.includes("gurugram") ||
          text.includes("noida") ||
          text.includes("faridabad") ||
          text.includes("ghaziabad");

        const matchesKolkata = (text: string) =>
          /\b(kolkata|calcutta|west bengal|howrah|siliguri|durgapur)\b/i.test(text) ||
          text.includes("kolkata") ||
          text.includes("calcutta") ||
          text.includes("west bengal") ||
          text.includes(" wb ") ||
          text.startsWith("wb ") ||
          text.endsWith(" wb");

        // Priority 1: Top-level Ad Campaign Name (e.g. "Delhi NCR leads" vs "Kolkata")
        let isDelhi = matchesDelhi(lowerCampaign);
        let isKolkata = matchesKolkata(lowerCampaign);

        // Priority 2: Adset / Ad Name if campaign name was not conclusive
        if (!isDelhi && !isKolkata) {
          isDelhi = matchesDelhi(lowerAdset) || matchesDelhi(lowerAd);
          isKolkata = matchesKolkata(lowerAdset) || matchesKolkata(lowerAd);
        }

        // Priority 3: Customer city or custom form questions
        if (!isDelhi && !isKolkata) {
          isDelhi = matchesDelhi(lowerCity) || matchesDelhi(lowerForm);
          isKolkata = matchesKolkata(lowerCity) || matchesKolkata(lowerForm);
        }

        // Priority 4: Combined text fallback (strictly excluding form IDs so form 9031550 never overrides Delhi)
        if (!isDelhi && !isKolkata) {
          const combined = [lowerCampaign, lowerAdset, lowerAd, lowerCity, lowerForm].join(" ");
          isDelhi = matchesDelhi(combined);
          isKolkata = matchesKolkata(combined);
        }

        // Conflict resolution: Campaign name is authoritative
        if (isDelhi && isKolkata) {
          if (matchesDelhi(lowerCampaign) && !matchesKolkata(lowerCampaign)) {
            isKolkata = false;
          } else if (matchesKolkata(lowerCampaign) && !matchesDelhi(lowerCampaign)) {
            isDelhi = false;
          } else if (matchesDelhi(lowerCity) && !matchesKolkata(lowerCity)) {
            isKolkata = false;
          } else if (matchesKolkata(lowerCity) && !matchesDelhi(lowerCity)) {
            isDelhi = false;
          }
        }

        let assignedOwnerId = "admin";
        let assignedOwnerName = "Admin";
        let routingReason = "Default Admin";

        if (isDelhi) {
          if (!leadCity) leadCity = "Delhi NCR";
          const assignedUser = await getNextBranchUserRoundRobin("delhi");
          if (assignedUser) {
            assignedOwnerId = assignedUser.id;
            assignedOwnerName = assignedUser.name;
            routingReason = `Delhi NCR Branch Round-Robin → ${assignedOwnerName}`;
          }
        } else if (isKolkata) {
          if (!leadCity) leadCity = "Kolkata";
          const assignedUser = await getNextBranchUserRoundRobin("kolkata");
          if (assignedUser) {
            assignedOwnerId = assignedUser.id;
            assignedOwnerName = assignedUser.name;
            routingReason = `Kolkata Branch Round-Robin → ${assignedOwnerName}`;
          }
        } else {
          const assignedUser = await getNextBranchUserRoundRobin("all");
          if (assignedUser) {
            assignedOwnerId = assignedUser.id;
            assignedOwnerName = assignedUser.name;
            routingReason = `Round-Robin (${assignedOwnerName})`;
          }
        }

        // Determine service category from adset, campaign, ad, form questions, or Form ID
        // Options: "Domestic Tours", "International Tours", "Flights/Hotels", "Others"
        let determinedService = "Domestic Tours"; // Default tour category
        const stringFormId = String(formId || "");

        if (
          lowerAdset.includes("international") ||
          lowerCampaign.includes("international") ||
          lowerAd.includes("international") ||
          lowerForm.includes("international") ||
          stringFormId.includes("9031550")
        ) {
          determinedService = "International Tours";
        } else if (
          lowerAdset.includes("domestic") ||
          lowerCampaign.includes("domestic") ||
          lowerAd.includes("domestic") ||
          lowerForm.includes("domestic") ||
          stringFormId.includes("1058624")
        ) {
          determinedService = "Domestic Tours";
        } else if (
          lowerAdset.includes("flight") ||
          lowerAdset.includes("hotel") ||
          lowerCampaign.includes("flight") ||
          lowerCampaign.includes("hotel")
        ) {
          determinedService = "Flights/Hotels";
        }

        const leadServices: string[] = [determinedService];

        // Keep ONLY customer form answers (no campaign, adset, ad, assigned, or form ID metadata)
        const formAnswers = extraFormFields.length > 0
          ? extraFormFields.map((f) => `• ${f}`).join("\n")
          : "";

        // Create lead in CRM Initial Stage for the assigned user
        const created = await createLead({
          ownerId: assignedOwnerId,
          name: leadName,
          phone: cleanPhone || rawPhone || "—",
          email: leadEmail,
          city: leadCity || undefined,
          channel: leadPlatform === "Instagram" ? "Instagram" : "Facebook",
          stage: "Initial",
          value: 0,
          notes: "",
          formNotes: formAnswers,
          services: leadServices,
          serviceType: leadServices[0],
          adName: adName || undefined,
          adsetName: adsetName || undefined,
          campaignName: campaignName || undefined,
        });

        results.push({
          status: "created",
          leadId: created.id,
          leadgenId,
          assignedTo: { id: assignedOwnerId, name: assignedOwnerName },
        });
      }
    }

    return NextResponse.json({ success: true, processed: results }, { status: 200 });
  } catch (error: any) {
    console.error("Meta Webhook Error:", error);
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}
