package gr.auction.eauction.auctions.controller;

import gr.auction.eauction.auctions.entity.AuctionEntity;
import gr.auction.eauction.auctions.entity.AuctionImageEntity;
import gr.auction.eauction.auctions.repository.AuctionImageRepository;
import gr.auction.eauction.auctions.repository.AuctionRepository;
import gr.auction.eauction.auctions.service.AuctionService;
import gr.auction.eauction.auctions.service.ImageStorageService;
import gr.auction.eauction.user.UserEntity;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.util.List;

import static org.springframework.http.HttpStatus.*;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/auctions")
public class AuctionImageController {

    private final AuctionRepository auctions;
    private final AuctionImageRepository images;
    private final ImageStorageService storage;
    private final AuctionService auctionService;

    private boolean canMutate(AuctionEntity a) {
        return java.time.Instant.now().isBefore(a.getStarted()) || a.getNumberOfBids() == 0;
    }

    @PostMapping(value = "/{id}/images", consumes = "multipart/form-data")
    public List<String> upload(@PathVariable Integer id,
                               @RequestPart("files") List<MultipartFile> files) {
        UserEntity me = auctionService.requireCurrentUser(); // must be verified logged in
        AuctionEntity a = auctions.findById(id)
                .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "auction_not_found"));

        if (!(auctionService.isAdmin(me) || (a.getSeller() != null && a.getSeller().getId().equals(me.getId())))) {
            throw new AccessDeniedException("not_owner_or_admin");
        }
        if (!canMutate(a)) {
            throw new ResponseStatusException(FORBIDDEN, "cannot_edit_after_start_or_after_first_bid");
        }

        for (MultipartFile f : files) {
            try {
                String filename = storage.store(f);
                AuctionImageEntity e = new AuctionImageEntity();
                e.setAuction(a);
                e.setFilename(filename);
                e.setContentType(f.getContentType() == null ? "application/octet-stream" : f.getContentType());
                e.setSize(f.getSize());
                images.save(e);
            } catch (IOException io) {
                // If one image fails, throw 500 with clear code
                throw new ResponseStatusException(INTERNAL_SERVER_ERROR, "image_store_failed");
            }
        }

        return images.findByAuction_IdOrderByIdAsc(id).stream()
            .map(img -> "/uploads/" + img.getFilename())
            .toList();

    }

}