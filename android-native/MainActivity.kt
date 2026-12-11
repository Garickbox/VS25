package ru.vs25.school

import android.os.Bundle
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(VS25NativePlugin::class.java)
        super.onCreate(savedInstanceState)
    }
}
