package gr.auction.eauction.common.dto;

import java.util.List;

public record PageDto<T>(List<T> content, int totalPages) {}
