package gr.auction.eauction.visit;

import gr.auction.eauction.auctions.entity.AuctionEntity;
import gr.auction.eauction.user.UserEntity;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.InetAddress;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

/**
 * Service for recording and reading auction views.
 * Uses Instant (UTC) instead of LocalDateTime for timestamps.
 */
@Service
@RequiredArgsConstructor
public class VisitService {

    private final AuctionVisitRepository repo;

    /** Default debounce window to prevent excessive entries from rapid refreshes. */
    private static final Duration DEFAULT_DEBOUNCE = Duration.ofMinutes(2);

    // ----------------------------
    // Public API (convenience)
    // ----------------------------

    /** Backward compatible with old API: simple record without metadata. */
    @Transactional
    public void touch(UserEntity user, AuctionEntity auction) {
        Integer userId = user != null ? user.getId() : null;
        Long auctionId = (auction == null || auction.getId() == null) ? null : auction.getId().longValue();
        recordView(userId, auctionId, null, null, null, DEFAULT_DEBOUNCE);
    }

    /** Record a view with metadata (session, user-agent, IP). */
    @Transactional
    public void touch(UserEntity user,
                      AuctionEntity auction,
                      String sessionId,
                      String userAgent,
                      String ipString) {
        Integer userId = user != null ? user.getId() : null;
        Long auctionId = (auction == null || auction.getId() == null) ? null : auction.getId().longValue();
        recordView(userId, auctionId, sessionId, userAgent, ipString, DEFAULT_DEBOUNCE);
    }

    /** Record a view using IDs (e.g. from controller) and default debounce. */
    @Transactional
    public AuctionVisitEntity recordView(Integer userId,
                                         Long auctionId,
                                         String sessionId,
                                         String userAgent,
                                         String ipString) {
        return recordView(userId, auctionId, sessionId, userAgent, ipString, DEFAULT_DEBOUNCE);
    }

    /** Overload for calls passing Integer auctionId. */
    @Transactional
    public AuctionVisitEntity recordView(Integer userId,
                                         Integer auctionId,
                                         String sessionId,
                                         String userAgent,
                                         String ipString,
                                         Duration debounceWindow) {
        Long aId = auctionId != null ? auctionId.longValue() : null;
        return recordView(userId, aId, sessionId, userAgent, ipString, debounceWindow);
    }

    /**
     * Record a view with adjustable debounce.
     * If the same user has visited the same auction recently (within debounceWindow),
     * update the last entry (update viewedAt and fill in metadata). Otherwise, create a new entry.
     */
    @Transactional
    public AuctionVisitEntity recordView(Integer userId,
                                         Long auctionId,
                                         String sessionId,
                                         String userAgent,
                                         String ipString,
                                         Duration debounceWindow) {

        if (userId == null || auctionId == null) {
            throw new IllegalArgumentException("userId and auctionId must not be null");
        }

        Instant now = Instant.now();

        if (debounceWindow != null && !debounceWindow.isZero() && !debounceWindow.isNegative()) {
            Instant cutoff = now.minus(debounceWindow);
            Optional<AuctionVisitEntity> lastOpt =
                    repo.findTopByUserIdAndAuctionIdOrderByViewedAtDesc(userId, auctionId);

            if (lastOpt.isPresent() && lastOpt.get().getViewedAt() != null
                    && !lastOpt.get().getViewedAt().isBefore(cutoff)) {
                // Update the most recent entry
                AuctionVisitEntity v = lastOpt.get();
                v.setViewedAt(now);
                v.setSessionId(firstNonBlank(sessionId, v.getSessionId()));
                v.setUserAgent(firstNonBlank(userAgent, v.getUserAgent()));
                v.setIp(toIpBytesOrDefault(ipString, v.getIp()));
                return repo.save(v);
            }
        }

    // Create a new view entry
        AuctionVisitEntity v = new AuctionVisitEntity();
        v.setUserId(userId);
        v.setAuctionId(auctionId);
        v.setViewedAt(now);
        v.setSessionId(trimToNull(sessionId));
        v.setUserAgent(trimToNull(userAgent));
        v.setIp(toIpBytes(ipString));
        return repo.save(v);
    }

    // ----------------------------
    // Read-side helpers
    // ----------------------------

    @Transactional(readOnly = true)
    public long totalViews(Long auctionId) {
        return repo.countByAuctionId(auctionId);
    }

    @Transactional(readOnly = true)
    public long uniqueViewers(Long auctionId) {
        return repo.countDistinctViewers(auctionId);
    }

    @Transactional(readOnly = true)
    public long viewsInWindow(Long auctionId, Instant fromInclusive, Instant toInclusive) {
        return repo.countByAuctionIdAndViewedAtBetween(auctionId, fromInclusive, toInclusive);
    }

    @Transactional(readOnly = true)
    public List<Long> recentViewedAuctionIds(Integer userId, int limit) {
        return repo.findRecentDistinctAuctionIdsByUser(userId, PageRequest.of(0, Math.max(1, limit)));
    }

    // ----------------------------
    // Housekeeping
    // ----------------------------

    /** Delete old entries before the cutoff (e.g. for GDPR/retention). */
    @Transactional
    public long purgeOlderThan(Instant cutoff) {
        return repo.deleteByViewedAtBefore(cutoff);
    }

    // ----------------------------
    // Utils
    // ----------------------------

    private static String trimToNull(String s) {
        if (s == null) return null;
        String t = s.trim();
        return t.isEmpty() ? null : t;
    }

    private static String firstNonBlank(String candidate, String fallback) {
        String t = trimToNull(candidate);
        return (t != null) ? t : fallback;
    }

    private static byte[] toIpBytes(String ip) {
        if (ip == null || ip.isBlank()) return null;
        try {
            return InetAddress.getByName(ip).getAddress(); // IPv4/IPv6
        } catch (Exception e) {
            return null;
        }
    }

    private static byte[] toIpBytesOrDefault(String ip, byte[] def) {
        byte[] b = toIpBytes(ip);
        return (b != null) ? b : def;
    }
}
