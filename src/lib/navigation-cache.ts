// Both the router and the visible menu use this lifetime. Refreshing the
// prefetched routes never extends the lifetime of a previously read page.
export const navigationCacheSeconds = 30;
