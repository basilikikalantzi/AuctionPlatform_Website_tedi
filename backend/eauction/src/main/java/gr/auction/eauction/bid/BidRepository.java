package gr.auction.eauction.bid;

import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface BidRepository extends JpaRepository<BidEntity, Integer> {

    @Query("""
        select b from BidEntity b
        join fetch b.bidder
        where b.auction.id = :auctionId
        order by b.time desc
    """)
    List<BidEntity> findByAuctionIdOrderByTimeDesc(@Param("auctionId") Integer auctionId);

    long countByBidderId(Integer bidderId);
}

