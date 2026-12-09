package com.example.demo.service;

import static com.example.demo.service.BusinessException.Kind.INVALID;
import static com.example.demo.service.MarketSupport.require;

import java.io.ByteArrayInputStream;
import java.util.Base64;
import java.util.Iterator;
import java.util.Locale;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

/** 真正读取图像内容；WebP 由 ImageIO 插件解码，限制解码前的像素和字节规模。 */
@Component
public class ProductImages {
  public void validate(String image) {
    require(image != null && image.length() <= 1400000, INVALID, "图片格式或大小无效");
    if (image.matches("/assets/[a-z-]+\\.svg")
        || image.matches("/assets/photos/catalog/pexels-[0-9]+\\.jpg")) {
      require(new ClassPathResource("static" + image).exists(), INVALID, "选择的商品图片资源不存在，请重新选择");
      return;
    }
    require(image.matches("data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+"), INVALID, "图片只支持 PNG、JPEG 或 WebP");
    ImageReader reader = null;
    try {
      String mime = image.substring(11, image.indexOf(';'));
      byte[] bytes = Base64.getDecoder().decode(image.substring(image.indexOf(',') + 1));
      require(bytes.length > 0 && bytes.length <= 1024 * 1024, INVALID, "每张图片不能超过1MB");
      try (var input = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
        Iterator<ImageReader> readers = ImageIO.getImageReaders(input);
        require(readers.hasNext(), INVALID, "图片内容无法解码，请重新选择完整的图片文件");
        reader = readers.next();
        reader.setInput(input, true, true);
        String format = reader.getFormatName().toLowerCase(Locale.ROOT);
        require(format.equals(mime) || mime.equals("jpeg") && format.equals("jpg"), INVALID, "图片实际内容与文件格式不一致");
        int width = reader.getWidth(0), height = reader.getHeight(0);
        require(width > 0 && height > 0 && width <= 8192 && height <= 8192
            && (long) width * height <= 16000000, INVALID, "图片尺寸过大，请使用不超过1600万像素的图片");
        require(reader.read(0) != null, INVALID, "图片内容无法解码");
      }
    } catch (BusinessException expected) {
      throw expected;
    } catch (Exception invalid) {
      throw new BusinessException(INVALID, "图片内容损坏或无法解码，请重新选择图片");
    } finally {
      if (reader != null) reader.dispose();
    }
  }
}
