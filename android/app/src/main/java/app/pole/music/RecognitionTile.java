package app.pole.music;
import android.service.quicksettings.TileService;
import android.app.PendingIntent;
import android.content.Intent;
public class RecognitionTile extends TileService {
    @Override public void onClick(){super.onClick();Intent intent=new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("recognize",true);if(android.os.Build.VERSION.SDK_INT>=34)startActivityAndCollapse(PendingIntent.getActivity(this,48,intent,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT));else startActivityAndCollapse(intent);}
}
