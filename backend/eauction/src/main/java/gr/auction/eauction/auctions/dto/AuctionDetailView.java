package gr.auction.eauction.auctions.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

public record AuctionDetailView(
    Integer id,
    String title,
    String description,
    BigDecimal currentPrice,
    BigDecimal buyPrice,
    BigDecimal firstBid,
    Integer numberOfBids,
    Instant started,       
    Instant ends,  
    String country,
    String city,
    String address,
    java.math.BigDecimal latitude,
    java.math.BigDecimal longitude,
    List<String> categories,
    Integer sellerId,
    String sellerUsername,
    Integer winnerId,         
    String winnerUsername,    
    List<String> imageUrls

) {}