package gr.auction.eauction.auctions.repository;

import org.springframework.data.jpa.repository.JpaRepository;

import gr.auction.eauction.auctions.entity.AuctionImageEntity;

import java.util.List;
import java.util.Optional;

public interface AuctionImageRepository extends JpaRepository<AuctionImageEntity, Integer> {

    // Right way to reference nested property auction.id
    List<AuctionImageEntity> findByAuction_IdOrderByIdAsc(Integer auctionId);

    // Right way to reference nested property auction.id + filename
    Optional<AuctionImageEntity> findByAuction_IdAndFilename(Integer auctionId, String filename);
}
