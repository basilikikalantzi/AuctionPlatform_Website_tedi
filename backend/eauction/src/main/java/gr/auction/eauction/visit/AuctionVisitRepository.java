package gr.auction.eauction.visit;


import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

// Repository interface for auction visit tracking and queries
public interface AuctionVisitRepository extends JpaRepository<AuctionVisitEntity, Long> {

       // Lookup methods for finding and deduplicating visits

       // Find the most recent visit for a user and auction
       Optional<AuctionVisitEntity> findTopByUserIdAndAuctionIdOrderByViewedAtDesc(Integer userId, Long auctionId);

       // Check if a visit exists for a user and auction
       boolean existsByUserIdAndAuctionId(Integer userId, Long auctionId);

       // Fetch visit timelines for users and auctions

       // Get all visits by user, ordered by most recent
       List<AuctionVisitEntity> findAllByUserIdOrderByViewedAtDesc(Integer userId);

       // Get all visits for an auction, ordered by most recent
       List<AuctionVisitEntity> findAllByAuctionIdOrderByViewedAtDesc(Long auctionId);

       // Paginated visits by user, ordered by most recent
       Page<AuctionVisitEntity> findByUserIdOrderByViewedAtDesc(Integer userId, Pageable pageable);

       // Paginated visits for an auction, ordered by most recent
       Page<AuctionVisitEntity> findByAuctionIdOrderByViewedAtDesc(Long auctionId, Pageable pageable);

       // Count queries for visits

       // Total number of visits for an auction
       long countByAuctionId(Long auctionId);

       // Number of visits for an auction in a time window
       long countByAuctionIdAndViewedAtBetween(Long auctionId, Instant from, Instant to);

    
       // Number of visits by a user to an auction after a given time
       long countByUserIdAndAuctionIdAndViewedAtAfter(Integer userId, Long auctionId, Instant after);

       // Total number of visits by a user
       long countByUserId(Integer userId);


       // Count distinct users who viewed an auction
       @Query("select count(distinct v.userId) from AuctionVisitEntity v where v.auctionId = :auctionId")
       long countDistinctViewers(@Param("auctionId") Long auctionId);

              // Count distinct users who viewed an auction in a time window
              @Query("""
                                    select count(distinct v.userId)
                                    from AuctionVisitEntity v
                                    where v.auctionId = :auctionId
                                           and v.viewedAt between :from and :to
                                    """)
              long countDistinctViewersInWindow(@Param("auctionId") Long auctionId,
                                                                                                                                     @Param("from") Instant from,
                                                                                                                                     @Param("to") Instant to);

       // Recent distinct auctions a user viewed (IDs only, ordered by last view)

    // Get IDs of recent distinct auctions a user viewed, ordered by last view
    @Query("""
           select v.auctionId
           from AuctionVisitEntity v
           where v.userId = :userId
           group by v.auctionId
           order by max(v.viewedAt) desc
           """)
    List<Long> findRecentDistinctAuctionIdsByUser(@Param("userId") Integer userId, Pageable pageable);
    // Get all visits by user (no ordering)
    List<AuctionVisitEntity> findAllByUserId(Integer userId);

       // Housekeeping queries

       // Delete visits before a certain date
       long deleteByViewedAtBefore(Instant cutoff);
}
