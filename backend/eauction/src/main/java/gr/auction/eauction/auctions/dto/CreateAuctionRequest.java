package gr.auction.eauction.auctions.dto;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;

import gr.auction.eauction.location.dto.LocationDto;

public record CreateAuctionRequest(
    @NotBlank String title,
    @NotBlank String description,
    @NotNull @Positive BigDecimal firstBid,
    @Positive @DecimalMin(value = "0.0", inclusive = true) BigDecimal buyPrice,
    @NotNull OffsetDateTime started,   
    @NotNull OffsetDateTime ends,
    @NotNull @Size(min=1) List<@NotBlank String> categories,
    LocationDto location
) {}
