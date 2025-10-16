package gr.auction.eauction.auctions.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public record AuctionSummaryView(
    Integer id,
    String title,
    BigDecimal currentPrice,
    BigDecimal buyPrice,
    BigDecimal firstBid,
    Integer numberOfBids,
    LocalDateTime started,
    LocalDateTime ends,
    List<String> categories
) {}