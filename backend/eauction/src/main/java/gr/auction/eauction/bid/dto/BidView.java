package gr.auction.eauction.bid.dto;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

public record BidView(
    String bidderUsername,
    int rating,
    String location,
    String country,
    BigDecimal amount,
    OffsetDateTime time
) {}
