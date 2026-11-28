"use client";

import Link from "next/link";
import { SearchResult } from "@/lib/search/searchEngine";
import {
  User,
  Users,
  Gift,
  CalendarDays,
  Heart,
  ChevronRight,
  Package,
  UserCircle
} from "lucide-react";
import { format } from "date-fns";

interface SearchResultItemProps {
  result: SearchResult;
  onClick?: () => void;
}

export function SearchResultItem({ result, onClick }: SearchResultItemProps) {
  // Get icon based on result type
  const getIcon = () => {
    switch (result.type) {
      case "person":
        return <User className="h-4 w-4 text-light-text-secondary" />;
      case "group":
        return <Users className="h-4 w-4 text-light-text-secondary" />;
      case "gift":
        return <Gift className="h-4 w-4 text-light-text-secondary" />;
      case "exchange":
        return <CalendarDays className="h-4 w-4 text-light-text-secondary" />;
      case "wishlist":
        return <Heart className="h-4 w-4 text-light-text-secondary" />;
      case "tracked_gift":
        return <Package className="h-4 w-4 text-light-text-secondary" />;
      case "recipient":
        return <UserCircle className="h-4 w-4 text-light-text-secondary" />;
      default:
        return null;
    }
  };

  // Get metadata display based on result type
  const getMetadataDisplay = () => {
    if (!result.metadata) return null;

    switch (result.type) {
      case "person":
        return (
          <span className="text-xs text-light-text-tertiary">
            {result.metadata.shared_groups} shared group{result.metadata.shared_groups !== 1 ? 's' : ''}
          </span>
        );
      case "group":
        return (
          <span className="text-xs text-light-text-tertiary capitalize">
            {result.metadata.type}
          </span>
        );
      case "wishlist":
        return result.metadata.price ? (
          <span className="text-xs font-medium text-success">
            ${parseFloat(result.metadata.price).toFixed(2)}
          </span>
        ) : null;
      case "gift":
        return (
          <div className="flex items-center gap-2 text-xs text-light-text-tertiary">
            {result.metadata.target_amount && (
              <span className="font-medium text-success">
                ${parseFloat(result.metadata.target_amount).toFixed(2)}
              </span>
            )}
            {result.metadata.group && (
              <span className="text-light-text-tertiary">• {result.metadata.group}</span>
            )}
          </div>
        );
      case "exchange":
        return (
          <div className="flex items-center gap-2 text-xs">
            {result.metadata.exchange_date && (
              <span className="text-light-text-tertiary">
                {format(new Date(result.metadata.exchange_date), "MMM d, yyyy")}
              </span>
            )}
            {result.metadata.days_until !== undefined && (
              <span className="px-1.5 py-0.5 rounded-full bg-primary-100 text-primary-700 font-medium">
                {result.metadata.days_until} day{result.metadata.days_until !== 1 ? 's' : ''}
              </span>
            )}
          </div>
        );
      case "tracked_gift":
        return (
          <div className="flex items-center gap-2 text-xs">
            {result.metadata.recipient_name && (
              <span className="text-light-text-tertiary">
                For: {result.metadata.recipient_name}
              </span>
            )}
            {result.metadata.status && (
              <span className="px-1.5 py-0.5 rounded-full bg-gold-tint text-gold-ink font-medium capitalize">
                {result.metadata.status}
              </span>
            )}
            {result.metadata.price && (
              <span className="font-medium text-success">
                ${parseFloat(result.metadata.price).toFixed(2)}
              </span>
            )}
          </div>
        );
      case "recipient":
        return (
          <div className="flex items-center gap-2 text-xs">
            <span className="px-1.5 py-0.5 rounded-full bg-gold-tint text-gold-ink font-medium">
              Gift Tracker
            </span>
            {result.metadata.gift_count !== undefined && (
              <span className="text-light-text-tertiary">
                {result.metadata.gift_count} gift{result.metadata.gift_count !== 1 ? 's' : ''}
              </span>
            )}
          </div>
        );
      default:
        return null;
    }
  };

  const iconWell = (
    <div className="flex-shrink-0 w-8 h-8 rounded-full bg-light-background-secondary flex items-center justify-center">
      {getIcon()}
    </div>
  );

  const content = (
    <div className="flex-1 min-w-0">
      <div className="flex items-center gap-2">
        <p className="text-sm font-medium text-light-text-primary truncate">{result.title}</p>
      </div>
      {result.description && (
        <p className="text-xs text-light-text-secondary truncate">
          {result.description}
        </p>
      )}
      {getMetadataDisplay()}
    </div>
  );

  // A person's row leads two places, so it is two links side by side rather
  // than one: the row itself to their wishlist (result.url), and Profile to
  // their profile. One link cannot hold another, which is why the row is a
  // plain box here and not the single Link every other kind of row is.
  const profileUrl = result.type === "person" ? result.metadata?.profile_url : undefined;
  if (typeof profileUrl === "string") {
    return (
      <div className="flex items-center gap-2 px-3 py-2 hover:bg-light-background-hover rounded-md transition-colors">
        <Link
          href={result.url}
          onClick={onClick}
          aria-label={`${result.title}'s wishlist`}
          className="group flex min-w-0 flex-1 items-center gap-3 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {iconWell}
          {content}
          <span className="flex-shrink-0 rounded-sm bg-accent px-2.5 py-1 text-xs font-medium text-accent-ink transition-colors group-hover:bg-accent-hover">
            Wishlist
          </span>
        </Link>
        <Link
          href={profileUrl}
          onClick={onClick}
          aria-label={`${result.title}'s profile`}
          className="flex-shrink-0 rounded-sm border border-control-line px-2.5 py-1 text-xs font-medium text-light-text-primary transition-colors hover:bg-light-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          Profile
        </Link>
      </div>
    );
  }

  return (
    <Link
      href={result.url}
      onClick={onClick}
      className="flex items-center gap-3 px-3 py-2 hover:bg-light-background-hover rounded-md transition-colors group"
    >
      {iconWell}
      {content}

      {/* Chevron */}
      <ChevronRight className="h-4 w-4 text-light-text-tertiary opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0" />
    </Link>
  );
}
