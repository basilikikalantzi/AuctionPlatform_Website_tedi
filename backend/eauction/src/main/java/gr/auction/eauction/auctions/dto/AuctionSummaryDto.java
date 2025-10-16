package gr.auction.eauction.auctions.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

public record AuctionSummaryDto(
        Integer id,
        String title,
        Instant started,
        Instant ends,
        BigDecimal currentPrice,
        BigDecimal buyPrice,
        Integer numberOfBids,
        List<String> categories
) {}
