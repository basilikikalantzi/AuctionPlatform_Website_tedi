package gr.auction.eauction.auctions.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.Locale;
import java.util.UUID;

@Service
public class ImageStorageService {

    private final Path root;

    public ImageStorageService(@Value("${app.upload.dir:uploads}") String uploadDir) throws IOException {
        this.root = Path.of(uploadDir).toAbsolutePath().normalize();
        Files.createDirectories(root);
    }

    private String detectExtension(MultipartFile file) {
        String ct = file.getContentType();
        if (ct != null) {
            switch (ct) {
                case "image/jpeg": return ".jpg";
                case "image/png":  return ".png";
                case "image/gif":  return ".gif";
                case "image/webp": return ".webp";
                case "image/svg+xml": return ".svg";
            }
        }
        String original = file.getOriginalFilename();
        if (original != null) {
            String name = original.toLowerCase(Locale.ROOT);
            if (name.endsWith(".jpeg") || name.endsWith(".jpg")) return ".jpg";
            if (name.endsWith(".png"))  return ".png";
            if (name.endsWith(".gif"))  return ".gif";
            if (name.endsWith(".webp")) return ".webp";
            if (name.endsWith(".svg"))  return ".svg";
        }
        return null; // will be 400 from store()
    }


    // Store image – returns the filename stored on disk.
    public String store(MultipartFile file) throws IOException {
        String ext = detectExtension(file);
        if (ext == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "unsupported_image_type");
        }
        String filename = UUID.randomUUID() + ext;
        Files.copy(file.getInputStream(), root.resolve(filename), StandardCopyOption.REPLACE_EXISTING);
        return filename;
    }


    // Delete image from disk (if exists).
    public void delete(String filename) throws IOException {
        if (filename == null || filename.isBlank()) return;
        Files.deleteIfExists(root.resolve(filename));
    }

}
